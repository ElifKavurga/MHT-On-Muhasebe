import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { MonthlyTotals } from '@shared/schemas/dashboard'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashMovementService } from './cash-movement-service'
import { DashboardService } from './dashboard-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: DashboardService
let invoices: InvoiceService
let cash: CashMovementService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, ?)')
  acc.run('Ana kasa', 'CASH', 5_000)
  acc.run('Banka', 'BANK', -1_000)
  // Bakiyeler hareketlerden türetilir: kurulumdaki bakiyelerin açılış hareketleri.
  db.exec(
    `INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening)
     VALUES (1, 'IN', 5000, '2026-01-01', 1), (2, 'OUT', 1000, '2026-01-01', 1)`
  )
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new DashboardService(db, session, undefined, () => new Date(NOW))
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

/** Türkiye saatiyle 15 Şubat 2026 öğleden önce; varsayılan dönem Şubat 2026'dır. */
const NOW = '2026-02-15T07:00:00Z'
const CUSTOMER = 1
const SUPPLIER = 2

const invoice = (
  type: 'SALES' | 'PURCHASE',
  party: number,
  date: string,
  unitPrice: number
): void => {
  invoices.create({
    type,
    accountPartyId: party,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20 }]
  })
}

describe('getSummaryStats', () => {
  it('veri yokken kasa dışındaki göstergeler sıfırdır', () => {
    expect(service.getSummaryStats()).toEqual({
      totalSales: 0,
      totalPurchases: 0,
      cashAssets: 4_000,
      cashByType: { cash: 5_000, bank: -1_000, pos: 0 },
      totalReceivable: 0,
      totalPayable: 0,
      period: {
        startDate: '2026-02-01',
        endDate: '2026-02-28',
        netSales: 0,
        grossSales: 0,
        invoiceCount: 0
      },
      previousPeriod: {
        startDate: '2026-01-01',
        endDate: '2026-01-15',
        netSales: 0,
        grossSales: 0,
        invoiceCount: 0
      }
    })
  })

  it('onaylı satış ve alış faturalarını ayrı ayrı toplar', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000) // 12.000
    invoice('SALES', CUSTOMER, '2026-02-02', 5_000) // 6.000
    invoice('PURCHASE', SUPPLIER, '2026-02-03', 20_000) // 24.000
    const s = service.getSummaryStats()
    expect(s.totalSales).toBe(18_000)
    expect(s.totalPurchases).toBe(24_000)
  })

  it('taslak ve iptal edilen faturalar toplama girmez', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-02',
      items: [{ productId: 1, quantity: 1, unitPrice: 50_000, vatRate: 20 }]
    })
    invoice('SALES', CUSTOMER, '2026-02-03', 5_000)
    invoices.cancel({ id: 3 })
    expect(service.getSummaryStats().totalSales).toBe(12_000)
  })

  it('kasa/banka bakiyelerini eksi bakiye dahil toplar', () => {
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (1, 'IN', 20000, '2026-02-09')"
    ).run()
    expect(service.getSummaryStats().cashAssets).toBe(25_000 - 1_000)
  })

  it('alacak ve borcu cari bazında netleştirir', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000) // müşteri 12.000 borçlu
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 20_000) // tedarikçiye 24.000 borç
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: 1, amount: 2_000 })
    const s = service.getSummaryStats()
    expect(s.totalReceivable).toBe(10_000)
    expect(s.totalPayable).toBe(24_000)
  })

  it('fazla tahsilat müşteriyi alacak tarafına geçirir, alacağa yazılmaz', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: 1, amount: 15_000 })
    const s = service.getSummaryStats()
    expect(s.totalReceivable).toBe(0)
    expect(s.totalPayable).toBe(3_000)
  })

  it('aynı carinin borç ve alacağı mahsup edilir; yalnızca net fark sayılır', () => {
    db.exec(
      `INSERT INTO AccountMovement (account_party_id, movement_type, debit_amount, credit_amount, date)
       VALUES (1, 'INVOICE_SALES', 9000, 0, '2026-02-01'), (1, 'INVOICE_PURCHASE', 0, 4000, '2026-02-02')`
    )
    const s = service.getSummaryStats()
    expect(s.totalReceivable).toBe(5_000)
    expect(s.totalPayable).toBe(0)
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() => service.getSummaryStats()).toThrow(AppError)
    expect(() => service.getRecentActivities()).toThrow(AppError)
  })
})

describe('getRecentActivities', () => {
  it('veri yokken boş liste döner', () => {
    expect(service.getRecentActivities()).toEqual({ items: [] })
  })

  it('fatura ve nakit hareketlerini birleşik, yeniden eskiye sıralar', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 4_000,
      date: '2026-02-05'
    })
    invoice('PURCHASE', SUPPLIER, '2026-02-03', 20_000)
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: 1,
      amount: 1_000,
      date: '2026-02-04'
    })
    const { items } = service.getRecentActivities()
    expect(items.map((i) => [i.kind, i.date, i.partyName, i.amount])).toEqual([
      ['COLLECTION', '2026-02-05', 'Müşteri A', 4_000],
      ['PAYMENT', '2026-02-04', 'Tedarikçi B', 1_000],
      ['PURCHASE_INVOICE', '2026-02-03', 'Tedarikçi B', 24_000],
      ['SALES_INVOICE', '2026-02-01', 'Müşteri A', 12_000]
    ])
    expect(new Set(items.map((i) => i.key)).size).toBe(4)
  })

  it('en fazla 10 kayıt getirir ve en yenileri seçer', () => {
    for (let day = 1; day <= 12; day++) {
      invoice('SALES', CUSTOMER, `2026-03-${String(day).padStart(2, '0')}`, 1_000)
    }
    const { items } = service.getRecentActivities()
    expect(items).toHaveLength(10)
    expect(items[0]?.date).toBe('2026-03-12')
    expect(items[9]?.date).toBe('2026-03-03')
  })

  it('taslak ve iptal faturaları listelemez', () => {
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-02',
      items: [{ productId: 1, quantity: 1, unitPrice: 1_000, vatRate: 20 }]
    })
    expect(service.getRecentActivities().items).toEqual([])
  })

  it('carisi olmayan nakit hareketinde hesap adını gösterir', () => {
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (1, 'IN', 700, '2026-02-09')"
    ).run()
    expect(service.getRecentActivities().items[0]).toMatchObject({
      kind: 'COLLECTION',
      partyName: 'Ana kasa',
      amount: 700
    })
  })
})

describe('IPC kanalları', () => {
  it('dashboard:get-summary yanıtı sözleşmeye uyar', async () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    const run = createIpcHandler('dashboard:get-summary', () => service.getSummaryStats())
    const result = await run(undefined)
    expect(result).toMatchObject({ ok: true, data: { totalSales: 12_000, cashAssets: 4_000 } })
  })

  it('dashboard:get-recent-activities yanıtı sözleşmeye uyar', async () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    const run = createIpcHandler('dashboard:get-recent-activities', () =>
      service.getRecentActivities()
    )
    const result = await run(undefined)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.items).toHaveLength(1)
  })

  it('istekle gelen beklenmeyen yükü reddeder', async () => {
    const run = createIpcHandler('dashboard:get-summary', () => service.getSummaryStats())
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('oturum yokken işleyici oturum hatası döner', async () => {
    session.end()
    const run = createIpcHandler('dashboard:get-summary', () => service.getSummaryStats())
    const result = await run(undefined)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

describe('KPI: bakiyeler hareketlerden türetilir', () => {
  it('kart alanlarındaki bakiye değil, hareket toplamı kullanılır', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000) // 12.000 alacak
    db.prepare('UPDATE CashAccount SET balance = 999999').run()
    db.prepare('UPDATE AccountParty SET borc_bakiye = 999999, alacak_bakiye = 0').run()
    const s = service.getSummaryStats()
    expect(s.cashAssets).toBe(4_000)
    expect(s.totalReceivable).toBe(12_000)
    expect(s.totalPayable).toBe(0)
  })

  it('kasa, banka ve POS bakiyelerini türüne göre ayırır; toplamları kasa/banka mevcududur', () => {
    db.prepare("INSERT INTO CashAccount (name, type) VALUES ('POS', 'POS')").run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (3, 'IN', 2500, '2026-02-03')"
    ).run()
    cash.createPayment({ accountPartyId: SUPPLIER, cashAccountId: 2, amount: 500 })
    const s = service.getSummaryStats()
    expect(s.cashByType).toEqual({ cash: 5_000, bank: -1_500, pos: 2_500 })
    expect(s.cashAssets).toBe(5_000 - 1_500 + 2_500)
  })

  it('pasife alınmış hesap ve carinin bakiyesi toplamda kalır', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id = ?').run(CUSTOMER)
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = 1').run()
    const s = service.getSummaryStats()
    expect(s.totalReceivable).toBe(12_000)
    expect(s.cashAssets).toBe(4_000)
  })

  it('iptal edilen fatura alacak/borcu sıfırlar', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 5_000)
    invoices.cancel({ id: 1 })
    invoices.cancel({ id: 2 })
    const s = service.getSummaryStats()
    expect(s.totalReceivable).toBe(0)
    expect(s.totalPayable).toBe(0)
  })

  it('tahsilat kasayı artırır ve alacağı aynı tutarda azaltır', () => {
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000)
    const before = service.getSummaryStats()
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: 1, amount: 3_000 })
    const after = service.getSummaryStats()
    expect(after.cashAssets - before.cashAssets).toBe(3_000)
    expect(before.totalReceivable - after.totalReceivable).toBe(3_000)
  })
})

describe('KPI: dönem cirosu', () => {
  it('varsayılan dönem bugünün takvim ayıdır; geçen ayın aynı günleriyle karşılaştırılır', () => {
    invoice('SALES', CUSTOMER, '2026-01-15', 1_000) // geçen ayın 15'i: karşılaştırmaya girer
    invoice('SALES', CUSTOMER, '2026-01-16', 4_000) // bugünden sonraki gün: girmez
    invoice('SALES', CUSTOMER, '2026-02-01', 10_000) // dönem başı
    invoice('SALES', CUSTOMER, '2026-02-28', 5_000) // dönem sonu
    invoice('SALES', CUSTOMER, '2026-03-01', 7_000) // sonraki ay, sayılmaz
    const s = service.getSummaryStats()
    expect(s.period).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
      netSales: 15_000,
      grossSales: 18_000,
      invoiceCount: 2
    })
    expect(s.previousPeriod).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-01-15',
      netSales: 1_000,
      grossSales: 1_200,
      invoiceCount: 1
    })
  })

  it('ay Türkiye saatine göre belirlenir', () => {
    // 31 Ocak 22:30 UTC = 1 Şubat 01:30 Türkiye saati.
    const s = new DashboardService(
      db,
      session,
      undefined,
      () => new Date('2026-01-31T22:30:00Z')
    ).getSummaryStats()
    expect(s.period.startDate).toBe('2026-02-01')
  })

  it('alış, taslak ve iptal edilen satış faturaları ciroya girmez', () => {
    invoice('SALES', CUSTOMER, '2026-02-02', 10_000)
    invoice('PURCHASE', SUPPLIER, '2026-02-03', 50_000)
    invoice('SALES', CUSTOMER, '2026-02-04', 8_000)
    invoices.cancel({ id: 3 })
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-05',
      items: [{ productId: 1, quantity: 1, unitPrice: 40_000, vatRate: 20 }]
    })
    expect(service.getSummaryStats().period).toMatchObject({
      netSales: 10_000,
      grossSales: 12_000,
      invoiceCount: 1
    })
  })

  it('KDV hariç ciro iskontolar düşülmüş ara toplamdır', () => {
    invoices.create({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-10',
      items: [{ productId: 1, quantity: 2, unitPrice: 5_000, vatRate: 20, discountAmount: 1_000 }]
    })
    const p = service.getSummaryStats().period
    expect(p.netSales).toBe(9_000)
    expect(p.grossSales).toBe(10_800)
  })

  it('istekle verilen dönemi ve aynı uzunluktaki önceki dönemi kullanır', () => {
    invoice('SALES', CUSTOMER, '2026-02-05', 1_000)
    invoice('SALES', CUSTOMER, '2026-02-12', 2_000)
    const s = service.getSummaryStats({ startDate: '2026-02-10', endDate: '2026-02-16' })
    expect(s.period).toMatchObject({ netSales: 2_000, invoiceCount: 1 })
    expect(s.previousPeriod).toMatchObject({
      startDate: '2026-02-03',
      endDate: '2026-02-09',
      netSales: 1_000
    })
  })

  it('virman ciroyu ve kasa/banka mevcudunu değiştirmez', () => {
    invoice('SALES', CUSTOMER, '2026-02-05', 1_000)
    const before = service.getSummaryStats()
    cash.transferBetweenAccounts({
      fromAccountId: 1,
      toAccountId: 2,
      amount: 2_000,
      date: '2026-02-06'
    })
    const after = service.getSummaryStats()
    expect(after.cashAssets).toBe(before.cashAssets)
    expect(after.period).toEqual(before.period)
    expect(after.cashByType).toEqual({ cash: 3_000, bank: 1_000, pos: 0 })
  })
})

describe('KPI: dönem isteği doğrulaması', () => {
  const call = (payload: unknown): ReturnType<ReturnType<typeof summaryHandler>> =>
    summaryHandler()(payload)
  const summaryHandler = () =>
    createIpcHandler('dashboard:get-summary', (request) => service.getSummaryStats(request))

  it('geçerli dönemle çalışır', async () => {
    const result = await call({ startDate: '2026-02-01', endDate: '2026-02-28' })
    expect(result).toMatchObject({ ok: true, data: { period: { startDate: '2026-02-01' } } })
  })

  it('bitişi başlangıçtan önce olan dönemi alan hatasıyla reddeder', async () => {
    const result = await call({ startDate: '2026-02-10', endDate: '2026-02-01' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    if (!result.ok) expect(result.fieldErrors?.['endDate']).toBeDefined()
  })

  it('geçersiz tarihi reddeder', async () => {
    const result = await call({ startDate: '2026-02-30', endDate: '2026-03-01' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })
})

describe('getCharts', () => {
  const monthOf = (key: string): MonthlyTotals | undefined =>
    service.getCharts().months.find((m) => m.month === key)

  it('bu ay dahil son 12 ay, en eskiden; hareketsiz aylar sıfır', () => {
    const c = service.getCharts()
    expect(c.startDate).toBe('2025-03-01')
    expect(c.endDate).toBe('2026-02-28')
    expect(c.months).toHaveLength(12)
    expect(c.months[0]?.month).toBe('2025-03')
    expect(c.months[11]?.month).toBe('2026-02')
    expect(c.months.every((m) => m.sales === 0 && m.cashIn === 0 && m.cashOut === 0)).toBe(true)
  })

  it('aylık satış: onaylı satış KDV hariç, ay sınırlarına göre; alış, taslak, iptal ve pencere dışı hariç', () => {
    invoice('SALES', CUSTOMER, '2026-01-31', 10_000)
    invoice('SALES', CUSTOMER, '2026-02-01', 5_000)
    invoice('PURCHASE', SUPPLIER, '2026-02-02', 50_000)
    invoice('SALES', CUSTOMER, '2026-02-03', 7_000)
    invoices.cancel({ id: 4 })
    invoice('SALES', CUSTOMER, '2025-02-28', 9_000) // 12 aylık pencerenin dışında
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-05',
      items: [{ productId: 1, quantity: 1, unitPrice: 40_000, vatRate: 20 }]
    })
    expect(monthOf('2026-01')?.sales).toBe(10_000)
    expect(monthOf('2026-02')?.sales).toBe(5_000)
    expect(service.getCharts().months.reduce((sum, m) => sum + m.sales, 0)).toBe(15_000)
  })

  it('aylık satış toplamı bu ayın ciro kartıyla aynıdır', () => {
    invoice('SALES', CUSTOMER, '2026-02-10', 3_000)
    invoice('SALES', CUSTOMER, '2026-02-20', 4_000)
    expect(monthOf('2026-02')?.sales).toBe(service.getSummaryStats().period.netSales)
  })

  it('nakit akışı: giriş ve çıkış; virman ve açılış bakiyesi sayılmaz', () => {
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 4_000,
      date: '2026-02-03'
    })
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: 2,
      amount: 1_500,
      date: '2026-02-04'
    })
    cash.transferBetweenAccounts({
      fromAccountId: 1,
      toAccountId: 2,
      amount: 2_000,
      date: '2026-02-05'
    })
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: 1,
      amount: 700,
      date: '2026-01-31'
    })
    expect(monthOf('2026-02')).toMatchObject({ cashIn: 4_000, cashOut: 1_500 })
    expect(monthOf('2026-01')).toMatchObject({ cashIn: 700, cashOut: 0 })
  })

  it('fatura durumu: kalan tutara göre ödendi/kısmi/ödenmedi; taslak ve iptal ayrı; alış sayılmaz', () => {
    invoice('SALES', CUSTOMER, '2026-01-05', 10_000) // 12.000, tamamen ödenir
    invoice('SALES', CUSTOMER, '2026-01-10', 10_000) // 12.000, 3.000 ödenir -> kısmi
    invoice('SALES', CUSTOMER, '2026-02-01', 5_000) // 6.000, ödenmedi
    invoice('SALES', CUSTOMER, '2026-02-02', 1_000) // iptal
    invoices.cancel({ id: 4 })
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-02-05',
      items: [{ productId: 1, quantity: 1, unitPrice: 2_000, vatRate: 20 }]
    })
    invoice('PURCHASE', SUPPLIER, '2026-02-06', 50_000)
    // Faturaya bağlı olmayan tahsilat en eski faturadan başlayarak kapatır.
    cash.createCollection({ accountPartyId: CUSTOMER, cashAccountId: 1, amount: 15_000 })
    expect(service.getCharts().invoiceStatus).toEqual([
      { status: 'PAID', count: 1, amount: 12_000 },
      { status: 'PARTIAL', count: 1, amount: 12_000 },
      { status: 'UNPAID', count: 1, amount: 6_000 },
      { status: 'DRAFT', count: 1, amount: 2_400 },
      { status: 'CANCELLED', count: 1, amount: 1_200 }
    ])
  })

  it('veri yokken tüm durumlar sıfır adetle döner', () => {
    expect(service.getCharts().invoiceStatus.map((s) => [s.status, s.count])).toEqual([
      ['PAID', 0],
      ['PARTIAL', 0],
      ['UNPAID', 0],
      ['DRAFT', 0],
      ['CANCELLED', 0]
    ])
  })

  it('oturum yoksa reddeder; kanal yanıtı sözleşmeye uyar ve yük kabul etmez', async () => {
    const run = createIpcHandler('dashboard:get-charts', () => service.getCharts())
    expect(await run(undefined)).toMatchObject({ ok: true, data: { startDate: '2025-03-01' } })
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    session.end()
    expect(() => service.getCharts()).toThrow(AppError)
  })
})
