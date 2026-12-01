import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcContract, type IpcChannel, type IpcRequest } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AccountMovementService } from './account-movement-service'
import { CashAccountService } from './cash-account-service'
import { CashMovementService } from './cash-movement-service'
import { DashboardService } from './dashboard-service'
import { DemoService } from './demo-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/**
 * S6-A1.5 / SRS S6-A1 kabul ölçütü: "Sayılar hareket kayıtlarıyla tutarlıdır."
 *
 * Gerçek migration'larla kurulan veritabanına örnek veri ve ek işlemler (fatura, iptal, kısmi ve
 * faturaya bağlı tahsilat, ödeme, virman, açılış bakiyeli hesap, kritik stok) yazılır. Ana sayfanın
 * her rakamı; hareket tablolarının ham satırlarından bu dosyada JavaScript ile ayrıca hesaplanan
 * değerle, kartlarda tutulan bakiye alanlarıyla ve başka ekranların servisleriyle (cari detay, fatura
 * listesi, kâr/zarar raporu) karşılaştırılır. Sorgunun aynısını tekrarlamamak için hesaplar SQL
 * toplamı değil, satır satır yapılır.
 */

/** Türkiye saatiyle 15 Aralık 2026 12:00. */
const NOW = new Date('2026-12-15T09:00:00Z')
const TODAY = '2026-12-15'

let db: Database.Database
let session: SessionStore
let dashboard: DashboardService
let invoices: InvoiceService
let cash: CashMovementService

interface InvoiceRow {
  id: number
  type: 'SALES' | 'PURCHASE'
  status: 'DRAFT' | 'ISSUED' | 'CANCELLED'
  account_party_id: number
  issue_date: string
  due_date: string | null
  subtotal: number
  grand_total: number
}
interface CashRow {
  cash_account_id: number
  type: 'IN' | 'OUT'
  amount: number
  date: string
  transfer_ref: string | null
  is_opening: 0 | 1
}

/** Girişi IPC'deki gibi kanal şemasından geçirir (varsayılanlar dolar). */
const input = <C extends IpcChannel>(channel: C, raw: unknown): IpcRequest<C> =>
  ipcContract[channel].request.parse(raw) as IpcRequest<C>

const all = <T>(sql: string): T[] => db.prepare(sql).all() as T[]
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)
const signed = (r: CashRow): number => (r.type === 'IN' ? r.amount : -r.amount)
const inRange = (d: string, from: string, to: string): boolean => d >= from && d <= to

/** Cari bazında borç - alacak, ham hareket satırlarından. */
function partyNets(): Map<number, number> {
  const nets = new Map<number, number>()
  for (const m of all<{ account_party_id: number; debit_amount: number; credit_amount: number }>(
    'SELECT account_party_id, debit_amount, credit_amount FROM AccountMovement'
  )) {
    nets.set(
      m.account_party_id,
      (nets.get(m.account_party_id) ?? 0) + m.debit_amount - m.credit_amount
    )
  }
  return nets
}

/** Ürün kartı; stok yalnızca fatura hareketleriyle oluşur. */
function createProduct(name: string, critical: number): number {
  return Number(
    db.prepare('INSERT INTO Product (name, critical_stock_level) VALUES (?, ?)').run(name, critical)
      .lastInsertRowid
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  dashboard = new DashboardService(db, session, undefined, () => NOW)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)

  new DemoService(db, session, () => true).seedData()

  const accounts = new CashAccountService(db, session)
  const payments = new InvoicePaymentService(db, session)

  // Kartlar doğrudan eklenir (bakiye alanı yok; bakiyeler aşağıdaki işlemlerle oluşur).
  const party = (name: string, type: string): number =>
    Number(
      db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)').run(name, type)
        .lastInsertRowid
    )
  const customer = party('Tutarlılık Müşteri', 'CUSTOMER')
  const supplier = party('Tutarlılık Tedarikçi', 'SUPPLIER')
  const account = (name: string, type: 'POS' | 'BANK', openingBalance: number): number =>
    accounts.create(
      input('cash-account:create', {
        code: '',
        name,
        type,
        bankName: '',
        iban: '',
        accountNumber: '',
        openingBalance
      })
    ).id
  const pos = account('POS hesabı', 'POS', 7_500)
  const bank = account('Eksi banka', 'BANK', -2_000)
  const pen = createProduct('Kritik kalem', 10)
  const book = createProduct('Bol defter', 2)
  const eraser = createProduct('Sınırda silgi', 3)

  const sell = (party: number, date: string, product: number, qty: number, due?: string): number =>
    invoices.create({
      type: 'SALES',
      accountPartyId: party,
      issueDate: date,
      dueDate: due ?? null,
      items: [{ productId: product, quantity: qty, unitPrice: 2_500, vatRate: 20 }]
    }).id
  const buy = (party: number, date: string, product: number, qty: number, due?: string): number =>
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: party,
      issueDate: date,
      dueDate: due ?? null,
      items: [{ productId: product, quantity: qty, unitPrice: 1_000, vatRate: 20 }]
    }).id

  // Stok girişi: kalem 12 (kritik 10), defter 20 (kritik 2).
  buy(supplier, '2026-11-20', pen, 12, '2026-12-20')
  buy(supplier, '2026-12-01', book, 20, '2026-12-10')
  buy(supplier, '2026-12-01', eraser, 3, '2026-12-31') // stok = kritik seviye
  // Bu ay satışlar: kalem 12 -> 4 (kritik), defter 20 -> 15.
  const s1 = sell(customer, '2026-12-02', pen, 5, '2026-12-12') // gecikmiş
  const s2 = sell(customer, '2026-12-05', pen, 3, '2026-12-18') // yaklaşan
  sell(customer, '2026-12-06', book, 5) // vadesiz -> peşin
  const s4 = sell(customer, '2026-12-07', book, 1)
  invoices.cancel({ id: s4 }) // iptal: ciro, alacak, stok etkisi geri alınır
  // Geçen ay satış (karşılaştırma dönemi 1-15 Kasım içinde).
  sell(customer, '2026-11-10', book, 1, '2026-11-25')
  invoices.createDraft({
    type: 'SALES',
    accountPartyId: customer,
    issueDate: '2026-12-08',
    items: [{ productId: book, quantity: 2, unitPrice: 2_500, vatRate: 20 }]
  })

  // Faturaya bağlı kısmi tahsilat, faturaya bağlı olmayan tahsilat, ödeme, virman.
  payments.payInvoice({ invoiceId: s1, cashAccountId: pos, amount: 5_000, date: '2026-12-13' })
  cash.createCollection({
    accountPartyId: customer,
    cashAccountId: bank,
    amount: 4_000,
    date: '2026-12-14'
  })
  cash.createPayment({
    accountPartyId: supplier,
    cashAccountId: pos,
    amount: 3_000,
    date: '2026-12-14'
  })
  cash.transferBetweenAccounts({
    fromAccountId: pos,
    toAccountId: bank,
    amount: 1_000,
    date: '2026-12-14'
  })
  expect(s2).toBeGreaterThan(0)
})

afterEach(() => {
  db.close()
  vi.useRealTimers()
})

describe('ana sayfa KPI ↔ hareket kayıtları', () => {
  it('toplam alacak ve borç = cari hareketlerinin cari bazında neti = kart bakiyeleri = cari detay', () => {
    const s = dashboard.getSummaryStats()
    const nets = [...partyNets().values()]
    expect(s.totalReceivable).toBe(sum(nets.filter((n) => n > 0)))
    expect(s.totalPayable).toBe(sum(nets.filter((n) => n < 0).map((n) => -n)))

    const cards = all<{ id: number; net: number }>(
      'SELECT id, borc_bakiye - alacak_bakiye AS net FROM AccountParty'
    )
    expect(s.totalReceivable).toBe(sum(cards.filter((c) => c.net > 0).map((c) => c.net)))
    expect(s.totalPayable).toBe(sum(cards.filter((c) => c.net < 0).map((c) => -c.net)))

    const detail = new AccountMovementService(db, session)
    const detailNets = cards.map(
      (c) => detail.getAccountPartyDetailWithSummary({ accountPartyId: c.id }).summary.netBalance
    )
    expect(detailNets).toEqual(cards.map((c) => partyNets().get(c.id) ?? 0))
  })

  it('kasa/banka mevcudu ve tür dağılımı = nakit hareketleri = hesap kartı bakiyeleri', () => {
    const s = dashboard.getSummaryStats()
    const rows = all<CashRow & { kind: 'CASH' | 'BANK' | 'POS' }>(
      `SELECT m.*, a.type AS kind FROM CashMovement m JOIN CashAccount a ON a.id = m.cash_account_id`
    )
    const byKind = (k: string): number => sum(rows.filter((r) => r.kind === k).map(signed))
    expect(s.cashByType).toEqual({ cash: byKind('CASH'), bank: byKind('BANK'), pos: byKind('POS') })
    expect(s.cashAssets).toBe(sum(rows.map(signed)))
    expect(s.cashAssets).toBe(
      sum(all<{ balance: number }>('SELECT balance FROM CashAccount').map((a) => a.balance))
    )
    expect(s.cashByType.pos).toBeGreaterThan(0)
  })

  it('dönem cirosu = bu ayın onaylı satış faturaları; KDV dahil tutar kâr/zarar raporuyla aynı', () => {
    const s = dashboard.getSummaryStats()
    const issued = all<InvoiceRow>(
      "SELECT * FROM Invoice WHERE type = 'SALES' AND status = 'ISSUED'"
    )
    const month = issued.filter((i) => inRange(i.issue_date, '2026-12-01', '2026-12-31'))
    expect(s.period).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      netSales: sum(month.map((i) => i.subtotal)),
      grossSales: sum(month.map((i) => i.grand_total)),
      invoiceCount: month.length
    })
    const prev = issued.filter((i) => inRange(i.issue_date, '2026-11-01', '2026-11-15'))
    expect(s.previousPeriod.netSales).toBe(sum(prev.map((i) => i.subtotal)))

    const report = new ReportService(db, session).getProfitLossReport({
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    })
    expect(s.period.grossSales).toBe(report.totalSales)
  })
})

describe('ana sayfa ↔ dönem raporu (S6-A2.2)', () => {
  it('aynı dönem için ciro, kasa/banka mevcudu ve nakit akışı iki ekranda aynıdır', () => {
    const s = dashboard.getSummaryStats()
    const reports = new ReportService(db, session)
    const month = reports.getPeriodReport({
      startDate: s.period.startDate,
      endDate: s.period.endDate
    })
    expect(month.income.net).toBe(s.period.netSales)
    expect(month.income.gross).toBe(s.period.grossSales)
    expect(month.income.invoiceCount).toBe(s.period.invoiceCount)
    // Dönem sonu bugünden sonra hareket olmadığı için bugünkü kasa/banka mevcuduna eşittir.
    expect(month.cash.closing).toBe(s.cashAssets)
    const thisMonth = dashboard.getCharts().months.at(-1)
    expect([month.cash.inflow, month.cash.outflow]).toEqual([thisMonth?.cashIn, thisMonth?.cashOut])
  })
})

describe('ana sayfa grafikleri ↔ hareket kayıtları', () => {
  it('aylık satış her ay için onaylı satışların KDV hariç toplamı; bu ay ciro kartıyla aynı', () => {
    const c = dashboard.getCharts()
    const issued = all<InvoiceRow>(
      "SELECT * FROM Invoice WHERE type = 'SALES' AND status = 'ISSUED'"
    )
    for (const m of c.months) {
      const expected = sum(
        issued.filter((i) => i.issue_date.startsWith(m.month)).map((i) => i.subtotal)
      )
      expect([m.month, m.sales]).toEqual([m.month, expected])
    }
    expect(c.months.at(-1)?.sales).toBe(dashboard.getSummaryStats().period.netSales)
  })

  it('nakit akışı virman ve açılış hariç giriş/çıkış; rapordaki tahsilat/ödemeyle aynı', () => {
    const c = dashboard.getCharts()
    const rows = all<CashRow>('SELECT * FROM CashMovement').filter(
      (r) => r.transfer_ref === null && r.is_opening === 0
    )
    for (const m of c.months) {
      const month = rows.filter((r) => r.date.startsWith(m.month))
      expect([m.month, m.cashIn, m.cashOut]).toEqual([
        m.month,
        sum(month.filter((r) => r.type === 'IN').map((r) => r.amount)),
        sum(month.filter((r) => r.type === 'OUT').map((r) => r.amount))
      ])
    }
    const report = new ReportService(db, session).getProfitLossReport({
      startDate: c.startDate,
      endDate: c.endDate
    })
    expect(sum(c.months.map((m) => m.cashIn))).toBe(report.totalCollections)
    expect(sum(c.months.map((m) => m.cashOut))).toBe(report.totalPayments)
  })

  it('fatura durumu adetleri pencerenin tüm satış faturalarını bir kez sayar; kalan tutar fatura listesiyle aynı', () => {
    const c = dashboard.getCharts()
    const sales = all<InvoiceRow>("SELECT * FROM Invoice WHERE type = 'SALES'").filter((i) =>
      inRange(i.issue_date, c.startDate, c.endDate)
    )
    expect(sum(c.invoiceStatus.map((s) => s.count))).toBe(sales.length)
    expect(sum(c.invoiceStatus.map((s) => s.amount))).toBe(sum(sales.map((i) => i.grand_total)))
    const byStatus = Object.fromEntries(c.invoiceStatus.map((s) => [s.status, s.count]))
    expect(byStatus['DRAFT']).toBe(sales.filter((i) => i.status === 'DRAFT').length)
    expect(byStatus['CANCELLED']).toBe(sales.filter((i) => i.status === 'CANCELLED').length)

    const list = invoices.list(
      input('invoice:list', { type: 'SALES', status: 'ISSUED', pageSize: 100 })
    )
    const listed = list.items.filter((i) => inRange(i.issueDate, c.startDate, c.endDate))
    const paid = listed.filter((i) => i.remainingAmount === 0).length
    const partial = listed.filter(
      (i) => (i.remainingAmount ?? 0) > 0 && (i.remainingAmount ?? 0) < i.grandTotal
    ).length
    expect([byStatus['PAID'], byStatus['PARTIAL']]).toEqual([paid, partial])
    expect(byStatus['PARTIAL']).toBeGreaterThan(0)
  })
})

describe('ana sayfa listeleri ↔ hareket kayıtları', () => {
  it('yaklaşan vadelerin kalan tutarı fatura listesindeki kalanla aynı; pencere ve gecikme doğru', () => {
    const d = dashboard.getUpcomingDues()
    const list = invoices.list(input('invoice:list', { status: 'ISSUED', pageSize: 100 })).items
    const remaining = new Map(list.map((i) => [i.id, i.remainingAmount]))
    const rows = all<InvoiceRow>("SELECT * FROM Invoice WHERE status = 'ISSUED'")
    const expected = rows
      .map((i) => ({ id: i.id, due: i.due_date ?? i.issue_date, left: remaining.get(i.id) ?? 0 }))
      .filter((i) => i.left > 0 && i.due <= '2026-12-22')
    const overdue = expected.filter((i) => i.due < TODAY)
    expect(d.overdue).toEqual({ count: overdue.length, amount: sum(overdue.map((i) => i.left)) })
    expect(d.upcoming.count).toBe(expected.length - overdue.length)
    for (const item of d.items) expect(item.remaining).toBe(remaining.get(item.invoiceId))
    expect(d.overdue.count).toBeGreaterThan(0)
    expect(d.upcoming.count).toBeGreaterThan(0)
  })

  it('kritik stok = stok hareketlerinden türeyen bakiye kuralı; kart stoğuyla aynı', () => {
    const s = dashboard.getCriticalStock()
    const stock = new Map<number, number>()
    for (const m of all<{ product_id: number; type: 'IN' | 'OUT'; quantity: number }>(
      'SELECT product_id, type, quantity FROM StockMovement'
    )) {
      stock.set(
        m.product_id,
        (stock.get(m.product_id) ?? 0) + (m.type === 'IN' ? m.quantity : -m.quantity)
      )
    }
    const products = all<{ id: number; critical_stock_level: number; stock_quantity: number }>(
      'SELECT id, critical_stock_level, stock_quantity FROM Product WHERE is_active = 1'
    )
    const critical = products.filter((p) => {
      const q = stock.get(p.id) ?? 0
      return (p.critical_stock_level > 0 && q <= p.critical_stock_level) || q < 0
    })
    expect(s.total).toBe(critical.length)
    for (const item of s.items) {
      expect(item.stock).toBe(stock.get(item.productId) ?? 0)
      expect(item.stock).toBe(products.find((p) => p.id === item.productId)?.stock_quantity)
    }
    expect(s.items.some((i) => i.name === 'Kritik kalem' && i.stock === 4)).toBe(true)
    expect(s.items.some((i) => i.name === 'Sınırda silgi' && i.stock === 3)).toBe(true)
    expect(s.items.some((i) => i.name === 'Bol defter')).toBe(false)
  })
})

describe('iptal ve virman toplamları bozmaz', () => {
  it('virman: kasa/banka mevcudu, nakit akışı ve ciro değişmez', () => {
    const before = { s: dashboard.getSummaryStats(), c: dashboard.getCharts() }
    cash.transferBetweenAccounts({ fromAccountId: 1, toAccountId: 2, amount: 500, date: TODAY })
    const after = { s: dashboard.getSummaryStats(), c: dashboard.getCharts() }
    expect(after.s.cashAssets).toBe(before.s.cashAssets)
    expect(after.s.period).toEqual(before.s.period)
    expect(after.c.months).toEqual(before.c.months)
  })

  it('iptal: fatura kesilip iptal edilince alacak, ciro ve stok eski hâline döner', () => {
    const before = {
      s: dashboard.getSummaryStats(),
      k: dashboard.getCriticalStock(),
      m: dashboard.getCharts().months
    }
    const productId =
      all<{ id: number }>("SELECT id FROM Product WHERE name = 'Bol defter'")[0]?.id ?? 0
    const id = invoices.create({
      type: 'SALES',
      accountPartyId: 1,
      issueDate: TODAY,
      items: [{ productId, quantity: 14, unitPrice: 9_000, vatRate: 20 }]
    }).id
    expect(dashboard.getCriticalStock().total).toBe(before.k.total + 1)
    invoices.cancel({ id })
    const after = dashboard.getSummaryStats()
    expect(after.totalReceivable).toBe(before.s.totalReceivable)
    expect(after.totalPayable).toBe(before.s.totalPayable)
    expect(after.period).toEqual(before.s.period)
    expect(dashboard.getCriticalStock()).toEqual(before.k)
    expect(dashboard.getCharts().months).toEqual(before.m)
  })
})
