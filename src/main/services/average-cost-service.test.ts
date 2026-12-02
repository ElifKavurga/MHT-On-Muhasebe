import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoiceService } from './invoice-service'

/** S7-A5.1: ağırlıklı ortalama maliyet; alış, satış, iade ve iptalde (tam sayı kuruş, KDV hariç). */

let db: Database.Database
let service: InvoiceService
const CUSTOMER = 1
const SUPPLIER = 2
const P = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  // 10 adet, ortalama 100 kuruş.
  db.prepare(
    "INSERT INTO Product (name, stock_quantity, average_cost) VALUES ('Kalem', 10, 100)"
  ).run()
  const session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

const buy = (quantity: number, unitPrice: number, vatRate = 20): number =>
  service.create({
    type: 'PURCHASE',
    accountPartyId: SUPPLIER,
    issueDate: '2026-03-01',
    items: [{ productId: P, quantity, unitPrice, vatRate }]
  }).id
const sell = (quantity: number): number =>
  service.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate: '2026-03-02',
    items: [{ productId: P, quantity, unitPrice: 9_000, vatRate: 20 }]
  }).id
const giveBack = (invoiceId: number, quantity: number): number => {
  const item = service.getById({ id: invoiceId }).items[0]
  if (!item) throw new Error('kalem yok')
  return service.createReturn({
    sourceInvoiceId: invoiceId,
    issueDate: '2026-03-10',
    description: '',
    items: [{ sourceItemId: item.id, quantity }]
  }).id
}
const state = (): { stock: number; avg: number } => {
  const r = db
    .prepare('SELECT stock_quantity s, average_cost a FROM Product WHERE id = ?')
    .get(P) as {
    s: number
    a: number
  }
  return { stock: r.s, avg: r.a }
}
const costs = (invoiceId: number): (number | null)[] =>
  (
    db
      .prepare('SELECT unit_cost c FROM StockMovement WHERE invoice_id = ? ORDER BY id')
      .all(invoiceId) as { c: number | null }[]
  ).map((r) => r.c)

describe('ağırlıklı ortalama maliyet', () => {
  it('alış ortalamayı günceller; KDV maliyete girmez; giriş hareketi giriş maliyetini yazar', () => {
    const id = buy(10, 200) // (10×100 + 10×200) / 20 = 150
    expect(state()).toEqual({ stock: 20, avg: 150 })
    expect(costs(id)).toEqual([200])
    buy(20, 300, 0) // (20×150 + 20×300) / 40 = 225
    expect(state()).toEqual({ stock: 40, avg: 225 })
  })

  it('yarım kuruş yukarı yuvarlanır', () => {
    buy(2, 109) // (10×100 + 2×109) / 12 = 101,5 → 102
    expect(state().avg).toBe(102)
    buy(1, 103) // (12×102 + 103) / 13 = 102,08 → 102
    expect(state().avg).toBe(102)
  })

  it('satış ortalamayı değiştirmez ve o anki maliyeti hareketine yazar', () => {
    buy(10, 200)
    const id = sell(5)
    expect(state()).toEqual({ stock: 15, avg: 150 })
    expect(costs(id)).toEqual([150])
  })

  it('stok sıfırken gelen alışta ortalama alış maliyeti olur', () => {
    sell(10)
    expect(state().stock).toBe(0)
    buy(4, 777)
    expect(state()).toEqual({ stock: 4, avg: 777 })
  })

  it('eksi stoktan sonraki alışta ortalama alış maliyeti olur', () => {
    db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
    sell(13)
    expect(state().stock).toBe(-3)
    buy(10, 400)
    expect(state()).toEqual({ stock: 7, avg: 400 })
  })

  it('satış iadesi ve iptali stoğu satışın çıktığı maliyetle geri alır', () => {
    buy(10, 200) // ort. 150
    const saleId = sell(6)
    buy(10, 450) // stok 14 + 10 = 24; ort. (14×150 + 10×450) / 24 = 275
    expect(state()).toEqual({ stock: 24, avg: 275 })
    const returnId = giveBack(saleId, 2) // 150'den girer: (24×275 + 2×150) / 26 = 265,4 → 265
    expect(costs(returnId)).toEqual([150])
    expect(state()).toEqual({ stock: 26, avg: 265 })
    service.cancel({ id: returnId }) // satış iadesi iptali: çıkış, ortalama değişmez
    expect(state()).toEqual({ stock: 24, avg: 265 })
    service.cancel({ id: saleId }) // 6 adet 150'den geri girer: (24×265 + 6×150) / 30 = 242
    expect(state()).toEqual({ stock: 30, avg: 242 })
  })

  it('alış iadesi ortalamayı değiştirmez; iptali iadenin çıktığı maliyetle geri girer', () => {
    const buyId = buy(10, 200) // ort. 150, stok 20
    const returnId = giveBack(buyId, 4)
    expect(costs(returnId)).toEqual([150])
    expect(state()).toEqual({ stock: 16, avg: 150 })
    service.cancel({ id: returnId })
    expect(state()).toEqual({ stock: 20, avg: 150 })
  })

  it('alış iptali ortalamayı değiştirmeden stoktan çıkarır', () => {
    const id = buy(10, 200)
    service.cancel({ id })
    expect(state()).toEqual({ stock: 10, avg: 150 })
  })
})

describe('migration 019', () => {
  it('mevcut ürünlerin ortalaması kart alış fiyatıdır; eski hareketin maliyeti boş kalır', () => {
    const fresh = new Database(':memory:')
    const migrations = loadMigrations()
    runMigrations(
      fresh,
      migrations.filter((m) => m.version < 19)
    )
    fresh.prepare("INSERT INTO Product (name, purchase_price) VALUES ('Eski', 4321)").run()
    fresh.prepare("INSERT INTO AccountParty (name, type) VALUES ('C', 'CUSTOMER')").run()
    runMigrations(fresh, migrations)
    expect((fresh.prepare('SELECT average_cost a FROM Product').get() as { a: number }).a).toBe(
      4321
    )
    fresh.close()
  })
})
