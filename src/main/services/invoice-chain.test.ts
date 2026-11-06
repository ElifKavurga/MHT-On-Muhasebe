import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountMovementService } from './account-movement-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let invoices: InvoiceService
let ekstre: AccountMovementService

const CUSTOMER = 1
const SUPPLIER = 2
const PRODUCT = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  // Senaryo 1: sıfır stoklu yeni ürün.
  db.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  ekstre = new AccountMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const stock = (): number =>
  (
    db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = ?').get(PRODUCT) as {
      s: number
    }
  ).s
const balances = (id: number): { borc: number; alacak: number } =>
  db
    .prepare('SELECT borc_bakiye AS borc, alacak_bakiye AS alacak FROM AccountParty WHERE id = ?')
    .get(id) as { borc: number; alacak: number }
const stockMovements = (): { type: string; quantity: number; invoice_id: number }[] =>
  db.prepare('SELECT type, quantity, invoice_id FROM StockMovement ORDER BY id').all() as {
    type: string
    quantity: number
    invoice_id: number
  }[]
const accountMovements = (): Record<string, unknown>[] =>
  db
    .prepare(
      'SELECT account_party_id AS party, invoice_id AS invoice, movement_type AS type, debit_amount AS debit, credit_amount AS credit FROM AccountMovement ORDER BY id'
    )
    .all() as Record<string, unknown>[]
const audit = (): string[] =>
  (
    db.prepare("SELECT action FROM AuditLog WHERE entity_type = 'Invoice' ORDER BY id").all() as {
      action: string
    }[]
  ).map((r) => r.action)

const purchase = (
  quantity: number,
  unitPrice = 5_000
): Parameters<InvoiceService['create']>[0] => ({
  type: 'PURCHASE',
  accountPartyId: SUPPLIER,
  issueDate: '2026-03-01',
  items: [{ productId: PRODUCT, quantity, unitPrice, vatRate: 20 }]
})
const sale = (quantity: number, unitPrice = 8_000): Parameters<InvoiceService['create']>[0] => ({
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-03-02',
  items: [{ productId: PRODUCT, quantity, unitPrice, vatRate: 20 }]
})

/** Stok bakiyesi ile hareketlerin toplamı, cari bakiyeler ile cari hareketlerin toplamı tutarlı olmalı. */
function expectConsistent(): void {
  const net = stockMovements().reduce((n, m) => n + (m.type === 'IN' ? m.quantity : -m.quantity), 0)
  expect(stock()).toBe(net)
  for (const id of [CUSTOMER, SUPPLIER]) {
    const { borc, alacak } = balances(id)
    const rows = accountMovements().filter((m) => m.party === id)
    const sum = rows.reduce((n, m) => n + (m.debit as number) - (m.credit as number), 0)
    expect(borc - alacak).toBe(sum)
    const page = ekstre.list({ accountPartyId: id, page: 1, pageSize: 50 })
    // Ekstrenin son (en yeni) yürüyen bakiyesi cari bakiyeye eşit olmalı.
    expect(page.items[0]?.runningBalance ?? 0).toBe(borc - alacak)
  }
}

describe('alış faturası akışı', () => {
  it('taslak stok ve tedarikçi bakiyesini etkilemez; iptali de etkilemez', () => {
    const draft = invoices.createDraft(purchase(100))
    expect(draft).toMatchObject({ status: 'DRAFT', invoiceNumber: null })
    expect(stock()).toBe(0)
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 0 })
    expect(stockMovements()).toEqual([])
    expect(accountMovements()).toEqual([])
    expect(invoices.cancel({ id: draft.id }).status).toBe('CANCELLED')
    expect(stock()).toBe(0)
    expect(stockMovements()).toEqual([])
    expect(accountMovements()).toEqual([])
    expect(audit()).toEqual(['INVOICE_DRAFT_CREATE', 'INVOICE_CANCEL'])
  })

  it('doğrudan onaylı alış stok girişi ve tedarikçi alacağı yazar; iptali ters yazar', () => {
    const invoice = invoices.create(purchase(10))
    expect(invoice).toMatchObject({ status: 'ISSUED', invoiceNumber: 'ALS-2026-0001' })
    expect(stock()).toBe(10)
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: invoice.grandTotal })
    expect(stockMovements()).toEqual([{ type: 'IN', quantity: 10, invoice_id: invoice.id }])
    invoices.cancel({ id: invoice.id })
    expect(stock()).toBe(0)
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 0 })
    expect(stockMovements().map((m) => m.type)).toEqual(['IN', 'OUT'])
    expectConsistent()
  })

  it('iptal edilmiş alış faturası tekrar iptal edilemez ve etkisi iki kez geri alınmaz', () => {
    const invoice = invoices.create(purchase(10))
    invoices.cancel({ id: invoice.id })
    expect(() => invoices.cancel({ id: invoice.id })).toThrow(/zaten iptal/)
    expect(stock()).toBe(0)
    expect(stockMovements()).toHaveLength(2)
  })
})

describe('alış → satış → iptal zinciri', () => {
  it('stok, cari bakiye, stok/cari hareketleri ve denetim kaydı baştan sona tutarlı kalır', () => {
    expect(stock()).toBe(0)

    // Senaryo 2: 100 adet alış (500.000 + %20 KDV = 600.000).
    const buy = invoices.create(purchase(100))
    expect(buy.grandTotal).toBe(600_000)
    expect(stock()).toBe(100)
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 600_000 })
    expectConsistent()

    // Senaryo 3: 40 adet satış (320.000 + %20 KDV = 384.000).
    const sell = invoices.create(sale(40))
    expect(sell).toMatchObject({ grandTotal: 384_000, invoiceNumber: 'SAT-2026-0001' })
    expect(stock()).toBe(60)
    expect(balances(CUSTOMER)).toEqual({ borc: 384_000, alacak: 0 })
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 600_000 })
    expectConsistent()

    // Senaryo 4: satış iptali.
    invoices.cancel({ id: sell.id })
    expect(stock()).toBe(100)
    expect(balances(CUSTOMER)).toEqual({ borc: 0, alacak: 0 })
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 600_000 })
    expectConsistent()

    // Senaryo 5: alış iptali.
    invoices.cancel({ id: buy.id })
    expect(stock()).toBe(0)
    expect(balances(SUPPLIER)).toEqual({ borc: 0, alacak: 0 })
    expectConsistent()

    // Stok hareketleri: alış girişi, satış çıkışı, satış iptali girişi, alış iptali çıkışı.
    expect(stockMovements()).toEqual([
      { type: 'IN', quantity: 100, invoice_id: buy.id },
      { type: 'OUT', quantity: 40, invoice_id: sell.id },
      { type: 'IN', quantity: 40, invoice_id: sell.id },
      { type: 'OUT', quantity: 100, invoice_id: buy.id }
    ])

    // Cari hareketler: her fatura ve her iptal kendi ters kaydıyla; hiçbir kayıt silinmedi.
    expect(accountMovements()).toEqual([
      { party: SUPPLIER, invoice: buy.id, type: 'INVOICE_PURCHASE', debit: 0, credit: 600_000 },
      { party: CUSTOMER, invoice: sell.id, type: 'INVOICE_SALES', debit: 384_000, credit: 0 },
      { party: CUSTOMER, invoice: sell.id, type: 'CANCEL', debit: 0, credit: 384_000 },
      { party: SUPPLIER, invoice: buy.id, type: 'CANCEL', debit: 600_000, credit: 0 }
    ])

    // Denetim kaydı: işlem sırasıyla.
    expect(audit()).toEqual([
      'INVOICE_CREATE',
      'INVOICE_CREATE',
      'INVOICE_CANCEL',
      'INVOICE_CANCEL'
    ])

    // Faturalar silinmez, iptal olarak kalır ve numaraları yeniden kullanılmaz.
    const statuses = db.prepare('SELECT status FROM Invoice ORDER BY id').all()
    expect(statuses).toEqual([{ status: 'CANCELLED' }, { status: 'CANCELLED' }])
    const next = invoices.create(purchase(1))
    expect(next.invoiceNumber).toBe('ALS-2026-0002')
  })

  it('alıştan önce satış stok yetmediği için reddedilir; zincir bozulmaz', () => {
    expect(() => invoices.create(sale(1))).toThrow(/Stok yetersiz|stok/i)
    expect(stockMovements()).toEqual([])
    invoices.create(purchase(5))
    invoices.create(sale(5))
    expect(stock()).toBe(0)
    expectConsistent()
  })

  it('iptal edilen satış, alış iptalinden önce yapılmazsa da alış iptali stoğu tutarlı bırakır', () => {
    const buy = invoices.create(purchase(100))
    invoices.create(sale(40))
    // Satış sürerken alış iptal edilirse stok eksiye düşer; hareketler yine de bakiyeyle uyumludur.
    invoices.cancel({ id: buy.id })
    expect(stock()).toBe(-40)
    expectConsistent()
  })
})
