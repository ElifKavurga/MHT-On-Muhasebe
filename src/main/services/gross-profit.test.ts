import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/** S7-A5.2: satış brüt kârı; dönem raporu ve ürün özeti aynı kaynaktan, ham tablolarla doğrulanır. */

let db: Database.Database
let invoices: InvoiceService
let reports: ReportService
const CUSTOMER = 1
const SUPPLIER = 2
const A = 1
const B = 2
const ALL = { startDate: '2000-01-01', endDate: '2099-12-31' }

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  const product = db.prepare(
    'INSERT INTO Product (name, stock_quantity, average_cost) VALUES (?, 10, 100)'
  )
  product.run('Kalem')
  product.run('Defter')
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  reports = new ReportService(db, session)
})
afterEach(() => {
  db.close()
})

const buy = (productId: number, quantity: number, unitPrice: number, issueDate: string): number =>
  invoices.create({
    type: 'PURCHASE',
    accountPartyId: SUPPLIER,
    issueDate,
    items: [{ productId, quantity, unitPrice, vatRate: 20 }]
  }).id
const sell = (productId: number, quantity: number, issueDate: string): number =>
  invoices.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate,
    items: [{ productId, quantity, unitPrice: 1_000, vatRate: 20 }]
  }).id
const giveBack = (invoiceId: number, quantity: number, issueDate: string): number => {
  const item = invoices.getById({ id: invoiceId }).items[0]
  if (!item) throw new Error('kalem yok')
  return invoices.createReturn({
    sourceInvoiceId: invoiceId,
    issueDate,
    description: '',
    items: [{ sourceItemId: item.id, quantity }]
  }).id
}

describe('satış brüt kârı', () => {
  it('net satış − ortalama maliyet; iade düşer, iptal edilen ve alış sayılmaz', () => {
    buy(A, 10, 200, '2026-03-01') // ort. 150
    const first = sell(A, 6, '2026-03-05') // net 6.000, maliyet 900
    const gone = sell(A, 2, '2026-03-06')
    invoices.cancel({ id: gone })
    giveBack(first, 2, '2026-03-07') // net -2.000, maliyet -300
    const r = reports.getPeriodReport(ALL)
    expect(r.grossProfit).toEqual({ salesNet: 4_000, cost: 600, profit: 3_400, unknownNet: 0 })
    // Gelir tarafıyla tutarlı: maliyeti bilinen satış = dönem geliri.
    expect(r.grossProfit.salesNet).toBe(r.income.net)
  })

  it('maliyeti kayıtlı olmayan eski satış kâra girmez, ayrıca gösterilir', () => {
    const old = sell(B, 3, '2026-02-01')
    db.prepare('UPDATE StockMovement SET unit_cost = NULL WHERE invoice_id = ?').run(old)
    sell(A, 2, '2026-02-02') // maliyet 2 × 100
    const r = reports.getPeriodReport(ALL)
    expect(r.grossProfit).toEqual({ salesNet: 2_000, cost: 200, profit: 1_800, unknownNet: 3_000 })
    expect(r.income.net).toBe(5_000)
  })

  it('maliyet satış anında sabitlenir: sonraki alış eski satışın kârını değiştirmez', () => {
    sell(A, 4, '2026-03-01') // maliyet 4 × 100
    buy(A, 10, 900, '2026-03-02')
    expect(reports.getPeriodReport(ALL).grossProfit).toMatchObject({ cost: 400, profit: 3_600 })
  })

  it('dönem süzgeci fatura tarihine göredir', () => {
    sell(A, 1, '2026-03-01')
    sell(A, 2, '2026-04-01')
    const march = reports.getPeriodReport({ startDate: '2026-03-01', endDate: '2026-03-31' })
    expect(march.grossProfit).toMatchObject({ salesNet: 1_000, cost: 100, profit: 900 })
  })

  it('ürün özeti satırları dönem toplamıyla aynıdır', () => {
    buy(A, 10, 200, '2026-03-01')
    const s = sell(A, 6, '2026-03-05')
    sell(B, 4, '2026-03-06')
    giveBack(s, 1, '2026-03-07')
    const old = sell(B, 1, '2026-03-08')
    db.prepare('UPDATE StockMovement SET unit_cost = NULL WHERE invoice_id = ?').run(old)
    const period = reports.getPeriodReport(ALL).grossProfit
    const summary = reports.getProductSummary({ ...ALL, status: 'all' })
    expect(summary.totals.cost).toBe(period.cost)
    expect(summary.totals.grossProfit).toBe(period.profit)
    expect(summary.totals.unknownCostNet).toBe(period.unknownNet)
    const a = summary.rows.find((x) => x.productId === A)
    // 5 adet net satış 5.000, maliyet 5 × 150
    expect(a).toMatchObject({ costKnownNet: 5_000, cost: 750, grossProfit: 4_250 })
    expect(summary.rows.find((x) => x.productId === B)).toMatchObject({
      cost: 400,
      grossProfit: 3_600,
      unknownCostNet: 1_000
    })
  })
})
