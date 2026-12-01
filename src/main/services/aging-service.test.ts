import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { AgingReport, AgingRow } from '@shared/schemas/aging'
import { agingBucket } from '@shared/schemas/aging'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AgingRepository } from '../repositories/aging-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { AgingService } from './aging-service'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'

/** S6-A3.1: alacak/borç yaşlandırma sorgusu. */

let db: Database.Database
let session: SessionStore
let service: AgingService
let invoices: InvoiceService
let cash: CashMovementService
let payments: InvoicePaymentService

const CUSTOMER = 1
const SUPPLIER = 2
const BOTH = 3
const KASA = 1
const TODAY = '2026-06-30'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T09:00:00Z`))
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type, code) VALUES (?, ?, ?)')
  party.run('Müşteri A', 'CUSTOMER', 'C1')
  party.run('Tedarikçi B', 'SUPPLIER', 'C2')
  party.run('İkisi C', 'BOTH', 'C3')
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new AgingService(db, session)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
  payments = new InvoicePaymentService(db, session)
})
afterEach(() => {
  db.close()
  vi.useRealTimers()
})

/** KDV %0 ile: genel toplam = birim fiyat (hesap kolay okunur). */
const invoice = (
  type: 'SALES' | 'PURCHASE',
  party: number,
  issueDate: string,
  dueDate: string | null,
  amount: number
): number =>
  invoices.create({
    type,
    accountPartyId: party,
    issueDate,
    dueDate,
    items: [{ productId: 1, quantity: 1, unitPrice: amount, vatRate: 0 }]
  }).id

const aging = (asOfDate = TODAY): AgingReport => service.getAging({ asOfDate })
const row = (rows: AgingRow[], party: number): AgingRow | undefined =>
  rows.find((r) => r.accountPartyId === party)

describe('agingBucket', () => {
  it.each([
    [-5, 'current'],
    [0, 'current'],
    [1, 'd1_30'],
    [30, 'd1_30'],
    [31, 'd31_60'],
    [60, 'd31_60'],
    [61, 'd61_90'],
    [90, 'd61_90'],
    [91, 'd90plus']
  ] as const)('%i gün -> %s', (days, bucket) => {
    expect(agingBucket(days)).toBe(bucket)
  })
})

describe('getAging', () => {
  it('veri yokken iki taraf da boş', () => {
    const r = aging()
    expect(r.receivable.rows).toEqual([])
    expect(r.payable.totals).toEqual({
      current: 0,
      d1_30: 0,
      d31_60: 0,
      d61_90: 0,
      d90plus: 0,
      advance: 0,
      total: 0
    })
  })

  it('açık satış faturaları vade tarihine göre dilimlere ayrılır; vade yoksa düzenleme tarihi', () => {
    invoice('SALES', CUSTOMER, '2026-06-01', '2026-07-15', 100) // vadesi gelmemiş
    invoice('SALES', CUSTOMER, '2026-06-01', '2026-06-30', 200) // bugün: vadesi gelmemiş
    invoice('SALES', CUSTOMER, '2026-05-01', '2026-05-31', 300) // 30 gün
    invoice('SALES', CUSTOMER, '2026-04-01', '2026-04-30', 400) // 61 gün
    invoice('SALES', CUSTOMER, '2026-01-01', null, 500) // vadesiz: 180 gün
    const r = row(aging().receivable.rows, CUSTOMER)
    expect(r).toMatchObject({
      code: 'C1',
      buckets: { current: 300, d1_30: 300, d31_60: 0, d61_90: 400, d90plus: 500 },
      advance: 0,
      total: 1_500,
      openInvoiceCount: 5,
      maxDaysOverdue: 180
    })
  })

  it('faturaya bağlı ödeme o faturadan, bağlı olmayan tahsilat en eski faturadan düşer', () => {
    const old = invoice('SALES', CUSTOMER, '2026-03-01', '2026-03-01', 1_000) // 121 gün
    const mid = invoice('SALES', CUSTOMER, '2026-05-01', '2026-05-15', 1_000) // 46 gün
    invoice('SALES', CUSTOMER, '2026-06-20', '2026-07-20', 1_000) // vadesi gelmemiş
    payments.payInvoice({ invoiceId: mid, cashAccountId: KASA, amount: 400, date: '2026-06-01' })
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 1_200,
      date: '2026-06-10'
    })
    // Bağlı olmayan 1.200: önce en eski (1.000) kapanır, sonra orta faturanın kalan 600'ünden 200.
    const r = row(aging().receivable.rows, CUSTOMER)
    expect(r?.buckets).toEqual({ current: 1_000, d1_30: 0, d31_60: 400, d61_90: 0, d90plus: 0 })
    expect(r?.openInvoiceCount).toBe(2)
    // Fatura listesindeki kalan tutarla aynı kural.
    const listRemaining = new InvoiceRepository(db).remainingByInvoice([CUSTOMER])
    expect(listRemaining.get(old)).toBe(0)
    expect(listRemaining.get(mid)).toBe(400)
  })

  it('fazla tahsilat avans olur; taraf toplamı eksiye düşebilir', () => {
    invoice('SALES', CUSTOMER, '2026-06-01', '2026-06-10', 1_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 1_300,
      date: '2026-06-15'
    })
    expect(row(aging().receivable.rows, CUSTOMER)).toMatchObject({
      advance: 300,
      total: -300,
      openInvoiceCount: 0,
      maxDaysOverdue: null
    })
  })

  it('alış faturaları ve ödemeler borç tarafındadır; hem müşteri hem tedarikçi cari iki tarafta da yer alır', () => {
    invoice('PURCHASE', SUPPLIER, '2026-06-01', '2026-06-20', 700) // 10 gün
    invoice('SALES', BOTH, '2026-06-01', '2026-07-01', 900)
    invoice('PURCHASE', BOTH, '2026-03-01', '2026-03-15', 250) // 107 gün
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: KASA,
      amount: 200,
      date: '2026-06-25'
    })
    const r = aging()
    expect(row(r.payable.rows, SUPPLIER)).toMatchObject({ buckets: { d1_30: 500 }, total: 500 })
    expect(row(r.receivable.rows, BOTH)?.total).toBe(900)
    expect(row(r.payable.rows, BOTH)).toMatchObject({ buckets: { d90plus: 250 }, total: 250 })
    expect(row(r.receivable.rows, SUPPLIER)).toBeUndefined()
  })

  it('her cari için alacak toplamı − borç toplamı = cari net bakiyesi', () => {
    invoice('SALES', CUSTOMER, '2026-01-10', '2026-02-10', 5_000)
    invoice('SALES', CUSTOMER, '2026-06-10', null, 3_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 6_000,
      date: '2026-06-12'
    })
    invoice('PURCHASE', SUPPLIER, '2026-02-01', '2026-03-01', 8_000)
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: KASA,
      amount: 9_000,
      date: '2026-06-01'
    })
    invoice('SALES', BOTH, '2026-05-01', '2026-05-30', 2_000)
    invoice('PURCHASE', BOTH, '2026-05-02', '2026-06-02', 1_500)
    const cancelled = invoice('SALES', BOTH, '2026-05-03', '2026-05-30', 4_000)
    invoices.cancel({ id: cancelled })
    const r = aging()
    const nets = new AgingRepository(db).partyNetAsOf(TODAY)
    for (const party of [CUSTOMER, SUPPLIER, BOTH]) {
      const rec = row(r.receivable.rows, party)?.total ?? 0
      const pay = row(r.payable.rows, party)?.total ?? 0
      expect([party, rec - pay]).toEqual([party, nets.get(party) ?? 0])
    }
    expect(r.receivable.totals.total - r.payable.totals.total).toBe(
      [...nets.values()].reduce((a, b) => a + b, 0)
    )
  })

  it('geçmiş rapor tarihi: sonraki fatura, ödeme ve iptal sayılmaz; gecikme o güne göre', () => {
    invoice('SALES', CUSTOMER, '2026-03-01', '2026-03-31', 1_000)
    const later = invoice('SALES', CUSTOMER, '2026-05-01', '2026-05-31', 2_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 1_000,
      date: '2026-06-15'
    })
    invoices.cancel({ id: later }) // iptal bugün (30 Haziran)
    // 30 Nisan: yalnızca ilk fatura vardı, 30 gün gecikmişti, tahsilat yoktu.
    expect(row(aging('2026-04-30').receivable.rows, CUSTOMER)).toMatchObject({
      buckets: { d1_30: 1_000 },
      total: 1_000
    })
    // 20 Haziran: iki fatura açık (iptal sonra), tahsilat en eskiyi kapatmış.
    expect(row(aging('2026-06-20').receivable.rows, CUSTOMER)).toMatchObject({
      buckets: { d1_30: 2_000 },
      openInvoiceCount: 1,
      total: 2_000
    })
    // Bugün: iptal edilen fatura yok, açık kalan yok.
    expect(row(aging().receivable.rows, CUSTOMER)).toBeUndefined()
  })

  it('taslak fatura sayılmaz; pasif cari listelenir ve işaretlenir', () => {
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-06-01',
      items: [{ productId: 1, quantity: 1, unitPrice: 999, vatRate: 0 }]
    })
    invoice('SALES', BOTH, '2026-06-01', '2026-06-01', 100)
    db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id = ?').run(BOTH)
    const r = aging()
    expect(row(r.receivable.rows, CUSTOMER)).toBeUndefined()
    expect(row(r.receivable.rows, BOTH)?.isActive).toBe(false)
  })

  it('en çok gecikmiş cari önce; dilim toplamları satırların toplamı', () => {
    invoice('SALES', CUSTOMER, '2026-06-01', '2026-06-25', 100)
    invoice('SALES', BOTH, '2026-01-01', '2026-01-10', 50)
    const r = aging()
    expect(r.receivable.rows.map((x) => x.accountPartyId)).toEqual([BOTH, CUSTOMER])
    expect(r.receivable.totals).toMatchObject({ d1_30: 100, d90plus: 50, total: 150 })
  })
})

describe('report:get-aging kanalı', () => {
  it('geçersiz tarih ve fazla alan doğrulama hatası; oturum ister', async () => {
    const run = createIpcHandler('report:get-aging', (r) => service.getAging(r))
    expect(await run({ asOfDate: '2026-02-30' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await run({ asOfDate: TODAY, x: 1 })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await run({ asOfDate: TODAY })).toMatchObject({ ok: true, data: { asOfDate: TODAY } })
    session.end()
    expect(() => service.getAging({ asOfDate: TODAY })).toThrow(AppError)
    const denied = await run({ asOfDate: TODAY })
    if (!denied.ok) expect(denied.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})
