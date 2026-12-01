import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { ProductSummaryReport, ProductSummaryRow } from '@shared/schemas/product-summary'
import { isCriticalStock } from '@shared/schemas/product-summary'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { DashboardService } from './dashboard-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/** S6-A3.3: ürün özet raporu. */

let db: Database.Database
let session: SessionStore
let reports: ReportService
let invoices: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2
const PEN = 1
const BOOK = 2
const IDLE = 3
const FEB = { startDate: '2026-02-01', endDate: '2026-02-28' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-02-20T09:00:00Z'))
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
  const product = db.prepare(
    'INSERT INTO Product (name, code, unit, critical_stock_level, stock_quantity) VALUES (?, ?, ?, ?, 0)'
  )
  product.run('Kalem', 'K1', 'ADET', 10)
  product.run('Defter', 'D1', 'ADET', 0)
  product.run('Hareketsiz', 'H1', 'ADET', 5)
  // Eksi stok durumunu sınamak için satışta stok yetersizliği engellenmesin.
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  reports = new ReportService(db, session)
  invoices = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
})

const invoice = (
  type: 'SALES' | 'PURCHASE',
  date: string,
  productId: number,
  quantity: number,
  unitPrice: number,
  discountTotal = 0
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate: date,
    discountTotal,
    items: [{ productId, quantity, unitPrice, vatRate: 20 }]
  }).id

const summary = (
  over: Partial<Parameters<ReportService['getProductSummary']>[0]> = {}
): ProductSummaryReport => reports.getProductSummary({ ...FEB, status: 'all', ...over })
const row = (r: ProductSummaryReport, id: number): ProductSummaryRow | undefined =>
  r.rows.find((x) => x.productId === id)

describe('isCriticalStock', () => {
  it.each([
    [10, 10, true],
    [11, 10, false],
    [0, 0, false],
    [-1, 0, true],
    [3, 5, true]
  ] as const)('stok %i, seviye %i -> %s', (stock, level, expected) => {
    expect(isCriticalStock(stock, level)).toBe(expected)
  })
})

describe('getProductSummary', () => {
  it('dönem başı, giriş, çıkış, dönem sonu stok; satış ve alış miktarı ve KDV hariç tutarı', () => {
    invoice('PURCHASE', '2026-01-10', PEN, 30, 100) // dönem başı 30
    invoice('PURCHASE', '2026-02-03', PEN, 5, 100)
    invoice('SALES', '2026-02-05', PEN, 22, 250)
    invoice('SALES', '2026-03-01', PEN, 1, 250) // dönem sonrası
    expect(row(summary(), PEN)).toMatchObject({
      code: 'K1',
      unit: 'ADET',
      openingStock: 30,
      stockIn: 5,
      stockOut: 22,
      closingStock: 13,
      criticalLevel: 10,
      isCritical: false,
      salesQty: 22,
      salesNet: 22 * 250,
      purchaseQty: 5,
      purchaseNet: 5 * 100
    })
  })

  it('kalem net tutarı fatura ara toplamıyla aynı (genel iskonto dağıtılmış)', () => {
    const id = invoice('SALES', '2026-02-05', BOOK, 3, 1_000, 500)
    const subtotal = (
      db.prepare('SELECT subtotal FROM Invoice WHERE id = ?').get(id) as { subtotal: number }
    ).subtotal
    expect(row(summary(), BOOK)?.salesNet).toBe(subtotal)
    expect(subtotal).toBe(2_500)
  })

  it('iptal edilen satış satışta sayılmaz; stokta çıkış ve iptal girişi görünür, dönem sonu değişmez', () => {
    invoice('PURCHASE', '2026-01-10', BOOK, 10, 100)
    const id = invoice('SALES', '2026-02-05', BOOK, 4, 500)
    invoices.cancel({ id }) // iptal hareketi 20 Şubat
    expect(row(summary(), BOOK)).toMatchObject({
      stockIn: 4,
      stockOut: 4,
      closingStock: 10,
      salesQty: 0,
      salesNet: 0
    })
  })

  it('dönem sonu stoku ürün kartı ve ana sayfa kritik stokuyla aynı; kritik işareti aynı kural', () => {
    invoice('PURCHASE', '2026-01-10', PEN, 12, 100)
    invoice('SALES', '2026-02-05', PEN, 4, 250) // 8 <= 10: kritik
    const r = summary({ startDate: '2026-01-01', endDate: '2026-12-31' })
    const card = db.prepare('SELECT stock_quantity AS q FROM Product WHERE id = ?').get(PEN) as {
      q: number
    }
    expect(row(r, PEN)).toMatchObject({ closingStock: card.q, isCritical: true })
    const dashboard = new DashboardService(db, session).getCriticalStock()
    expect(dashboard.items.find((i) => i.productId === PEN)?.stock).toBe(8)
    expect(r.totals.criticalCount).toBe(1)
  })

  it('eksi stok kritik sayılır', () => {
    invoice('SALES', '2026-02-05', BOOK, 2, 500)
    expect(row(summary(), BOOK)).toMatchObject({ closingStock: -2, isCritical: true })
  })

  it('hareketi ve stoğu olmayan ürün listelenmez; yalnızca dönem başı stoku olan listelenir', () => {
    invoice('PURCHASE', '2026-01-10', BOOK, 3, 100)
    const r = summary()
    expect(row(r, IDLE)).toBeUndefined()
    expect(row(r, BOOK)).toMatchObject({
      openingStock: 3,
      stockIn: 0,
      stockOut: 0,
      closingStock: 3
    })
  })

  it('durum süzgeci ve toplamlar', () => {
    invoice('SALES', '2026-02-05', PEN, 1, 1_000)
    invoice('PURCHASE', '2026-02-06', BOOK, 2, 300)
    db.prepare('UPDATE Product SET is_active = 0 WHERE id = ?').run(BOOK)
    expect(summary({ status: 'active' }).rows.map((r) => r.productId)).toEqual([PEN])
    expect(summary({ status: 'passive' }).rows.map((r) => r.productId)).toEqual([BOOK])
    const all = summary()
    expect(row(all, BOOK)?.isActive).toBe(false)
    expect(all.totals).toMatchObject({ salesNet: 1_000, purchaseNet: 600 })
  })

  it('dönem raporundaki gelir ve gider KDV hariç tutarlarıyla aynı', () => {
    invoice('SALES', '2026-02-05', PEN, 3, 333)
    invoice('SALES', '2026-02-06', BOOK, 2, 1_000, 100)
    invoice('PURCHASE', '2026-02-07', BOOK, 5, 210)
    const period = reports.getPeriodReport(FEB)
    expect(summary().totals).toMatchObject({
      salesNet: period.income.net,
      purchaseNet: period.expense.net
    })
  })
})

describe('report:get-product-summary kanalı', () => {
  it('ters aralık, bilinmeyen durum ve fazla alan reddedilir; oturum ister', async () => {
    const run = createIpcHandler('report:get-product-summary', (r) => reports.getProductSummary(r))
    expect(await run({ startDate: '2026-02-10', endDate: '2026-02-01' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await run({ ...FEB, status: 'x' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await run({ ...FEB, x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run(FEB)).toMatchObject({ ok: true, data: { startDate: FEB.startDate } })
    session.end()
    expect(() => reports.getProductSummary({ ...FEB, status: 'all' })).toThrow(AppError)
    const denied = await run(FEB)
    if (!denied.ok) expect(denied.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})
