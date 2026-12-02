import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { QuickSaleService } from './quick-sale-service'

let db: Database.Database
let service: QuickSaleService
let invoices: InvoiceService

const CASH = 1
const BANK = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, 0)')
  acc.run('Kasa', 'CASH')
  acc.run('Banka', 'BANK')
  // 100,00 TL + %20 KDV = 120,00 TL; stok 10
  db.prepare(
    "INSERT INTO Product (name, code, sale_price, vat_rate, stock_quantity) VALUES ('Kalem', 'STK-0001', 10000, 20, 10)"
  ).run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Ayşe', 'CUSTOMER')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  service = new QuickSaleService(db, session, invoices, new InvoicePaymentService(db, session))
})
afterEach(() => {
  db.close()
})

const sale = (over: Record<string, unknown> = {}) =>
  service.complete({
    items: [{ productId: 1, quantity: 2 }],
    method: 'CASH',
    cashAccountId: CASH,
    accountPartyId: null,
    ...over
  })
const balance = (id: number): number =>
  (db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as { balance: number })
    .balance
const stock = (): number =>
  (db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = 1').get() as { s: number }).s
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('QuickSaleService', () => {
  it('nakit: fiyat karttan, fatura kapanır, kasa artar, stok düşer, perakende cari açılır', () => {
    const r = sale()
    expect(r.grandTotal).toBe(24_000)
    expect(balance(CASH)).toBe(24_000)
    expect(stock()).toBe(8)
    expect(invoices.getById({ id: r.invoiceId }).remainingAmount).toBe(0)
    const retail = db.prepare("SELECT name, type FROM AccountParty WHERE code = 'PERAKENDE'").get()
    expect(retail).toEqual({ name: 'Perakende müşteri', type: 'CUSTOMER' })
    // İkinci satış aynı cariyi kullanır
    sale()
    expect(count('AccountParty')).toBe(2)
  })

  it('kart: banka hesabına yazılır; kasa hesabıyla kart olmaz', () => {
    sale({ method: 'CARD', cashAccountId: BANK })
    expect(balance(BANK)).toBe(24_000)
    expect(() => sale({ method: 'CARD', cashAccountId: CASH })).toThrow()
    expect(() => sale({ method: 'CASH', cashAccountId: BANK })).toThrow()
  })

  it('veresiye: ödeme yok, cari borçlanır; gerçek cari şart', () => {
    const r = sale({ method: 'CREDIT', cashAccountId: null, accountPartyId: 1 })
    expect(invoices.getById({ id: r.invoiceId }).remainingAmount).toBe(24_000)
    expect(count('Payment')).toBe(0)
    expect(balance(CASH)).toBe(0)
    expect(() => sale({ method: 'CREDIT', cashAccountId: null })).toThrow()
    sale() // perakende cari oluşur
    const retail = (
      db.prepare("SELECT id FROM AccountParty WHERE code='PERAKENDE'").get() as { id: number }
    ).id
    expect(() => sale({ method: 'CREDIT', cashAccountId: null, accountPartyId: retail })).toThrow()
  })

  it('hata olursa tamamı geri alınır (stok yetersiz: ne fatura ne tahsilat ne cari)', () => {
    expect(() => sale({ items: [{ productId: 1, quantity: 50 }] })).toThrow()
    expect(count('Invoice')).toBe(0)
    expect(count('Payment')).toBe(0)
    expect(count('AccountParty')).toBe(1)
    expect(balance(CASH)).toBe(0)
    expect(stock()).toBe(10)
  })

  it('pasif ürün ve oturumsuz çağrı reddedilir; aynı ürün kalemleri birleşir', () => {
    db.prepare('UPDATE Product SET is_active = 0').run()
    expect(() => sale()).toThrow(/pasif/)
    db.prepare('UPDATE Product SET is_active = 1').run()
    const r = sale({
      items: [
        { productId: 1, quantity: 1 },
        { productId: 1, quantity: 2 }
      ]
    })
    expect(invoices.getById({ id: r.invoiceId }).items).toHaveLength(1)
    expect(r.grandTotal).toBe(36_000)
    const anon = new QuickSaleService(
      db,
      new SessionStore(),
      invoices,
      new InvoicePaymentService(db, new SessionStore())
    )
    expect(() =>
      anon.complete({
        items: [{ productId: 1, quantity: 1 }],
        method: 'CASH',
        cashAccountId: CASH,
        accountPartyId: null
      })
    ).toThrow()
  })
})
