import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashMovementService } from './cash-movement-service'
import { CashflowService } from './cashflow-service'
import { DashboardService } from './dashboard-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'

/** S6-A5.1: projeksiyonun gerçek veriyle hesaplanması ve kanal. */

let db: Database.Database
let session: SessionStore
let invoices: InvoiceService
let cash: CashMovementService
let service: CashflowService
const NOW = new Date('2026-12-01T09:00:00Z')
const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Banka', 'BANK')").run()
  db.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
  service = new CashflowService(db, session, () => NOW)
  db.prepare(
    "INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (1, 'IN', 50000, '2026-01-01', 1)"
  ).run()
})
afterEach(() => {
  db.close()
})

const invoice = (
  type: 'SALES' | 'PURCHASE',
  issueDate: string,
  dueDate: string | null,
  net: number
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate,
    dueDate,
    items: [{ productId: 1, quantity: 1, unitPrice: net, vatRate: 0 }]
  }).id

describe('CashflowService.getProjection', () => {
  it('mevcut = kasa/banka hareketleri (virman toplamı değiştirmez) = ana sayfa kasa/banka', () => {
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 5_000,
      date: '2026-11-10'
    })
    cash.transferBetweenAccounts({
      fromAccountId: 1,
      toAccountId: 2,
      amount: 3_000,
      date: '2026-11-11'
    })
    const p = service.getProjection()
    expect(p.opening).toBe(55_000)
    expect(p.opening).toBe(
      new DashboardService(db, session, undefined, () => NOW).getSummaryStats().cashAssets
    )
  })

  it('planlı tahsilat/ödeme kalan tutardan, vade gününe; vadesiz fatura düzenlendiği gün', () => {
    const s = invoice('SALES', '2026-11-25', '2026-12-10', 10_000)
    new InvoicePaymentService(db, session).payInvoice({
      invoiceId: s,
      cashAccountId: KASA,
      amount: 4_000,
      date: '2026-11-28'
    })
    invoice('PURCHASE', '2026-12-01', null, 20_000) // vadesiz: bugün
    invoice('SALES', '2026-11-30', '2027-01-15', 99_000) // ufuk dışı
    const p = service.getProjection()
    const day = (date: string) => p.days.find((d) => d.date === date)
    expect(day('2026-12-01')).toMatchObject({ outflow: 20_000, closing: 54_000 - 20_000 })
    expect(day('2026-12-10')).toMatchObject({ inflow: 6_000 })
    expect(day('2026-12-10')?.items[0]).toMatchObject({ invoiceId: s, amount: 6_000 })
    expect(p.totals.closing).toBe(54_000 - 20_000 + 6_000)
  })

  it('iptal ve taslak fatura planlanmaz; vadesi geçmiş ayrı', () => {
    const c = invoice('SALES', '2026-11-25', '2026-12-05', 7_000)
    invoices.cancel({ id: c })
    invoices.createDraft({
      type: 'PURCHASE',
      accountPartyId: SUPPLIER,
      issueDate: '2026-12-01',
      dueDate: '2026-12-02',
      items: [{ productId: 1, quantity: 1, unitPrice: 9_000, vatRate: 0 }]
    })
    invoice('SALES', '2026-10-01', '2026-11-01', 3_000)
    const p = service.getProjection()
    expect(p.totals).toMatchObject({ inflow: 0, outflow: 0 })
    expect(p.overdue).toMatchObject({
      receivable: 3_000,
      receivableCount: 1,
      closingIfSettled: p.totals.closing + 3_000
    })
  })

  it('tahsilat girilince planlı tahsilat azalır ve bakiye bugüne geçer', () => {
    invoice('SALES', '2026-11-25', '2026-12-10', 10_000)
    const before = service.getProjection()
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 10_000,
      date: '2026-12-01'
    })
    const after = service.getProjection()
    expect(after.opening - before.opening).toBe(10_000)
    expect(before.totals.inflow - after.totals.inflow).toBe(10_000)
    expect(after.totals.closing).toBe(before.totals.closing)
  })

  it('kanal: yük kabul etmez; oturum ister', async () => {
    const run = createIpcHandler('cashflow:get-projection', () => service.getProjection())
    expect(await run(undefined)).toMatchObject({
      ok: true,
      data: { startDate: '2026-12-01', endDate: '2026-12-31' }
    })
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    session.end()
    expect(() => service.getProjection()).toThrow(AppError)
    const denied = await run(undefined)
    if (!denied.ok) expect(denied.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})
