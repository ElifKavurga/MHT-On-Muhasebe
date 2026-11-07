import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashMovementService } from './cash-movement-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

let db: Database.Database
let session: SessionStore
let service: ReportService
let invoices: InvoiceService
let cash: CashMovementService

const CUSTOMER = 1
const SUPPLIER = 2
const YEAR = { startDate: '2026-01-01', endDate: '2026-12-31' }

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Ana kasa', 'CASH', 0)").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new ReportService(db, session)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const invoice = (
  type: 'SALES' | 'PURCHASE',
  party: number,
  date: string,
  unitPrice: number
): number =>
  invoices.create({
    type,
    accountPartyId: party,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20 }]
  }).id

describe('getProfitLossReport', () => {
  it('veri yokken tüm tutarlar sıfırdır', () => {
    expect(service.getProfitLossReport(YEAR)).toEqual({
      ...YEAR,
      totalSales: 0,
      totalPurchases: 0,
      totalVatCollected: 0,
      totalVatPaid: 0,
      netVatPosition: 0,
      totalCollections: 0,
      totalPayments: 0,
      grossProfit: 0,
      invoiceCount: 0,
      cashMovementCount: 0
    })
  })

  it('satış, alış, KDV, tahsilat ve ödemeyi hesaplar', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000) // 12.000, KDV 2.000
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 4_000) // 4.800, KDV 800
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 5_000,
      date: '2026-02-03'
    })
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: 1,
      amount: 1_500,
      date: '2026-02-04'
    })
    const r = service.getProfitLossReport(YEAR)
    expect(r).toMatchObject({
      totalSales: 12_000,
      totalPurchases: 4_800,
      totalVatCollected: 2_000,
      totalVatPaid: 800,
      netVatPosition: 1_200,
      totalCollections: 5_000,
      totalPayments: 1_500,
      grossProfit: 7_200,
      invoiceCount: 2,
      cashMovementCount: 2
    })
  })

  it('alış satıştan büyükse brüt zarar ve devreden KDV negatiftir', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 1_000)
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 5_000)
    const r = service.getProfitLossReport(YEAR)
    expect(r.grossProfit).toBe(1_200 - 6_000)
    expect(r.netVatPosition).toBe(200 - 1_000)
  })

  it('aralık uçları dahildir, dışındaki kayıtlar sayılmaz', () => {
    invoice('SALES', CUSTOMER, '2026-01-31', 1_000)
    invoice('SALES', CUSTOMER, '2026-02-01', 2_000)
    invoice('SALES', CUSTOMER, '2026-02-28', 3_000)
    invoice('SALES', CUSTOMER, '2026-03-01', 4_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 100,
      date: '2026-01-31'
    })
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 200,
      date: '2026-02-01'
    })
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 300,
      date: '2026-03-01'
    })
    const r = service.getProfitLossReport({ startDate: '2026-02-01', endDate: '2026-02-28' })
    expect(r.totalSales).toBe(2_400 + 3_600)
    expect(r.invoiceCount).toBe(2)
    expect(r.totalCollections).toBe(200)
    expect(r.cashMovementCount).toBe(1)
  })

  it('tek günlük aralık çalışır', () => {
    invoice('SALES', CUSTOMER, '2026-05-05', 1_000)
    const r = service.getProfitLossReport({ startDate: '2026-05-05', endDate: '2026-05-05' })
    expect(r.totalSales).toBe(1_200)
  })

  it('taslak ve iptal edilen faturalar sayılmaz', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 1_000)
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-02',
      items: [{ productId: 1, quantity: 1, unitPrice: 9_000, vatRate: 20 }]
    })
    const cancelled = invoice('SALES', CUSTOMER, '2026-02-03', 5_000)
    invoices.cancel({ id: cancelled })
    const r = service.getProfitLossReport(YEAR)
    expect(r.totalSales).toBe(1_200)
    expect(r.invoiceCount).toBe(1)
  })

  it('geçersiz veya ters aralığı reddeder', () => {
    expect(() =>
      service.getProfitLossReport({ startDate: '2026-03-01', endDate: '2026-02-01' })
    ).toThrow()
    expect(() =>
      service.getProfitLossReport({ startDate: '2026-13-01', endDate: '2026-14-01' })
    ).toThrow()
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() => service.getProfitLossReport(YEAR)).toThrow(AppError)
  })
})

describe('report:get-profit-loss kanalı', () => {
  const run = (): ReturnType<typeof createIpcHandler<'report:get-profit-loss'>> =>
    createIpcHandler('report:get-profit-loss', (request) => service.getProfitLossReport(request))

  it('geçerli istekte raporu döner', async () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    const result = await run()(YEAR)
    expect(result).toMatchObject({ ok: true, data: { totalSales: 12_000, grossProfit: 12_000 } })
  })

  it('ters aralık ve eksik alanda alan hatası döner', async () => {
    const reversed = await run()({ startDate: '2026-03-01', endDate: '2026-02-01' })
    expect(reversed).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    if (!reversed.ok) expect(reversed.fieldErrors?.['endDate']?.length).toBeGreaterThan(0)
    expect(await run()({ startDate: '2026-01-01' })).toMatchObject({ ok: false })
    expect(await run()(undefined)).toMatchObject({ ok: false })
  })

  it('beklenmeyen alanı reddeder', async () => {
    expect(await run()({ ...YEAR, extra: 1 })).toMatchObject({ ok: false })
  })

  it('oturum yokken oturum hatası döner', async () => {
    session.end()
    const result = await run()(YEAR)
    expect(result).toMatchObject({ ok: false, code: AppErrorCode.UNAUTHORIZED })
  })
})
