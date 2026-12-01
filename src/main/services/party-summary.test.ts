import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { PartySummaryReport, PartySummaryRow } from '@shared/schemas/party-summary'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementService } from './account-movement-service'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/** S6-A3.2: cari özet raporu. */

let db: Database.Database
let session: SessionStore
let reports: ReportService
let invoices: InvoiceService
let cash: CashMovementService

const CUSTOMER = 1
const SUPPLIER = 2
const BOTH = 3
const IDLE = 4
const KASA = 1
const FEB = { startDate: '2026-02-01', endDate: '2026-02-28' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-02-20T09:00:00Z'))
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type, code) VALUES (?, ?, ?)')
  party.run('Müşteri A', 'CUSTOMER', 'C1')
  party.run('Tedarikçi B', 'SUPPLIER', 'C2')
  party.run('İkisi C', 'BOTH', 'C3')
  party.run('Hareketsiz D', 'CUSTOMER', 'C4')
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  reports = new ReportService(db, session)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
})

const invoice = (type: 'SALES' | 'PURCHASE', party: number, date: string, amount: number): number =>
  invoices.create({
    type,
    accountPartyId: party,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice: amount, vatRate: 0 }]
  }).id

const summary = (
  over: Partial<Parameters<ReportService['getPartySummary']>[0]> = {}
): PartySummaryReport => reports.getPartySummary({ ...FEB, status: 'all', ...over })
const row = (r: PartySummaryReport, id: number): PartySummaryRow | undefined =>
  r.rows.find((x) => x.accountPartyId === id)

describe('getPartySummary', () => {
  it('dönem başı, borç, alacak, dönem sonu; satış ve tahsilat ayrı', () => {
    invoice('SALES', CUSTOMER, '2026-01-10', 5_000) // dönem başı borç 5.000
    invoice('SALES', CUSTOMER, '2026-02-05', 3_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 4_000,
      date: '2026-02-10'
    })
    invoice('SALES', CUSTOMER, '2026-03-01', 9_999) // dönem sonrası
    expect(row(summary(), CUSTOMER)).toMatchObject({
      code: 'C1',
      type: 'CUSTOMER',
      opening: 5_000,
      debit: 3_000,
      credit: 4_000,
      closing: 4_000,
      sales: 3_000,
      salesCount: 1,
      collections: 4_000,
      purchases: 0,
      payments: 0
    })
  })

  it('faturaya bağlı tahsilat da tahsilattır; alış ve ödeme borç tarafında', () => {
    const s = invoice('SALES', CUSTOMER, '2026-02-02', 2_000)
    new InvoicePaymentService(db, session).payInvoice({
      invoiceId: s,
      cashAccountId: KASA,
      amount: 500,
      date: '2026-02-03'
    })
    invoice('PURCHASE', SUPPLIER, '2026-02-04', 7_000)
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: KASA,
      amount: 2_500,
      date: '2026-02-05'
    })
    const r = summary()
    expect(row(r, CUSTOMER)).toMatchObject({ collections: 500, closing: 1_500 })
    expect(row(r, SUPPLIER)).toMatchObject({
      debit: 2_500,
      credit: 7_000,
      closing: -4_500,
      purchases: 7_000,
      purchaseCount: 1,
      payments: 2_500
    })
  })

  it('iptal edilen fatura satışta sayılmaz; borç ve alacakta (ekstre gibi) görünür, bakiye değişmez', () => {
    const id = invoice('SALES', CUSTOMER, '2026-02-02', 2_000)
    invoices.cancel({ id })
    expect(row(summary(), CUSTOMER)).toMatchObject({
      debit: 2_000,
      credit: 2_000,
      closing: 0,
      sales: 0,
      salesCount: 0
    })
  })

  it('dönem sonu bakiyesi cari ekstresi ve kart bakiyesiyle aynı', () => {
    invoice('SALES', BOTH, '2026-01-15', 4_000)
    invoice('PURCHASE', BOTH, '2026-02-15', 1_500)
    cash.createCollection({
      accountPartyId: BOTH,
      cashAccountId: KASA,
      amount: 1_000,
      date: '2026-02-16'
    })
    const r = summary({ startDate: '2026-01-01', endDate: '2026-12-31' })
    const detail = new AccountMovementService(db, session).getAccountPartyDetailWithSummary({
      accountPartyId: BOTH
    })
    expect(row(r, BOTH)?.closing).toBe(detail.summary.netBalance)
    const card = db
      .prepare('SELECT borc_bakiye - alacak_bakiye AS net FROM AccountParty WHERE id = ?')
      .get(BOTH) as { net: number }
    expect(row(r, BOTH)?.closing).toBe(card.net)
  })

  it('hareketi ve bakiyesi olmayan cari listelenmez; yalnızca dönem başı bakiyesi olan listelenir', () => {
    invoice('SALES', CUSTOMER, '2026-01-10', 1_000)
    const r = summary()
    expect(row(r, IDLE)).toBeUndefined()
    expect(row(r, CUSTOMER)).toMatchObject({ opening: 1_000, debit: 0, credit: 0, closing: 1_000 })
  })

  it('tür süzgeci: müşteri seçilince hem müşteri hem tedarikçi olan da gelir; durum süzgeci', () => {
    invoice('SALES', CUSTOMER, '2026-02-02', 100)
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 100)
    invoice('SALES', BOTH, '2026-02-02', 100)
    db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id = ?').run(BOTH)
    const ids = (r: PartySummaryReport): number[] => r.rows.map((x) => x.accountPartyId).sort()
    expect(ids(summary({ type: 'CUSTOMER' }))).toEqual([CUSTOMER, BOTH])
    expect(ids(summary({ type: 'SUPPLIER' }))).toEqual([SUPPLIER, BOTH])
    expect(ids(summary({ type: 'BOTH' }))).toEqual([BOTH])
    expect(ids(summary({ status: 'active' }))).toEqual([CUSTOMER, SUPPLIER])
    expect(ids(summary({ status: 'passive' }))).toEqual([BOTH])
    expect(row(summary(), BOTH)?.isActive).toBe(false)
  })

  it('toplamlar satırların toplamıdır; dönem sonu toplamı = dönem başı + borç − alacak', () => {
    invoice('SALES', CUSTOMER, '2026-01-05', 1_000)
    invoice('SALES', CUSTOMER, '2026-02-05', 2_000)
    invoice('PURCHASE', SUPPLIER, '2026-02-06', 3_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 700,
      date: '2026-02-07'
    })
    const r = summary()
    for (const key of [
      'opening',
      'debit',
      'credit',
      'closing',
      'sales',
      'purchases',
      'collections'
    ] as const) {
      expect([key, r.totals[key]]).toEqual([key, r.rows.reduce((s, x) => s + x[key], 0)])
    }
    expect(r.totals.closing).toBe(r.totals.opening + r.totals.debit - r.totals.credit)
  })
})

describe('report:get-party-summary kanalı', () => {
  it('ters aralık, bilinmeyen tür ve fazla alan reddedilir; oturum ister', async () => {
    const run = createIpcHandler('report:get-party-summary', (r) => reports.getPartySummary(r))
    const reversed = await run({ startDate: '2026-02-10', endDate: '2026-02-01' })
    expect(reversed).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run({ ...FEB, type: 'X' })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run({ ...FEB, x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run(FEB)).toMatchObject({ ok: true, data: { startDate: FEB.startDate } })
    session.end()
    expect(() => reports.getPartySummary({ ...FEB, status: 'all' })).toThrow(AppError)
    const denied = await run(FEB)
    if (!denied.ok) expect(denied.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})
