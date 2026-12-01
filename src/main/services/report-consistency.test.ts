import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcContract, type IpcChannel, type IpcRequest } from '@shared/ipc/contract'
import type { PeriodReport } from '@shared/schemas/report'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { ExportService } from '../export/export-service'
import { createListExporters } from '../export/list-exporters'
import { AccountPartyService } from './account-party-service'
import { CashAccountService } from './cash-account-service'
import { CashMovementService } from './cash-movement-service'
import { DemoService } from './demo-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ProductService } from './product-service'
import { AgingService } from './aging-service'
import { AuditLogService } from './audit-log-service'
import { CashflowService } from './cashflow-service'
import { CashDayService } from './cash-day-service'
import { ReportService } from './report-service'

/**
 * S6-A2.4: Raporlar sayfasının sayıları hareket kayıtlarıyla tutarlıdır ve tarih aralığı değişince
 * doğru güncellenir (SRS S6-A2 kabul ölçütü).
 *
 * Örnek veri + üç aya yayılan işlemler (satış, alış, iskonto, iptal, taslak, faturaya bağlı ve bağlı
 * olmayan tahsilat, ödeme, virman, dönem içinde açılan hesap). Her rakam ham tablolardan bu dosyada
 * satır satır hesaplanan değerle karşılaştırılır; ardışık dönemlerde toplanabilir rakamların toplamı
 * bütün döneme, bir dönemin sonu sonrakinin başına eşittir; dışa aktarılan dosya ekrandakiyle aynıdır.
 */

const NOW = new Date('2026-12-20T09:00:00Z')

let db: Database.Database
let session: SessionStore
let reports: ReportService
let dir: string

const input = <C extends IpcChannel>(channel: C, raw: unknown): IpcRequest<C> =>
  ipcContract[channel].request.parse(raw) as IpcRequest<C>

interface InvoiceRow {
  type: 'SALES' | 'PURCHASE'
  status: string
  issue_date: string
  subtotal: number
  vat_total: number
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

const all = <T>(sql: string): T[] => db.prepare(sql).all() as T[]
const sum = (v: number[]): number => v.reduce((a, b) => a + b, 0)
const between = (d: string, from: string, to: string): boolean => d >= from && d <= to
const signed = (r: CashRow): number => (r.type === 'IN' ? r.amount : -r.amount)

/** Raporun beklenen değerleri, ham satırlardan (SQL toplamı kullanılmadan). */
function expected(from: string, to: string) {
  const inv = all<InvoiceRow>('SELECT * FROM Invoice').filter(
    (i) => i.status === 'ISSUED' && between(i.issue_date, from, to)
  )
  const side = (type: string) => {
    const rows = inv.filter((i) => i.type === type)
    return {
      net: sum(rows.map((i) => i.subtotal)),
      vat: sum(rows.map((i) => i.vat_total)),
      gross: sum(rows.map((i) => i.grand_total)),
      invoiceCount: rows.length
    }
  }
  const cash = all<CashRow>('SELECT * FROM CashMovement')
  const inPeriod = cash.filter((c) => between(c.date, from, to))
  const plain = inPeriod.filter((c) => c.transfer_ref === null && c.is_opening === 0)
  return {
    income: side('SALES'),
    expense: side('PURCHASE'),
    cash: {
      opening: sum(cash.filter((c) => c.date < from).map(signed)),
      openingEntries: sum(inPeriod.filter((c) => c.is_opening === 1).map(signed)),
      inflow: sum(plain.filter((c) => c.type === 'IN').map((c) => c.amount)),
      outflow: sum(plain.filter((c) => c.type === 'OUT').map((c) => c.amount)),
      closing: sum(cash.filter((c) => c.date <= to).map(signed))
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  dir = mkdtempSync(join(tmpdir(), 'mht-report-'))
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  reports = new ReportService(db, session)
  new DemoService(db, session, () => true).seedData()

  const invoices = new InvoiceService(db, session)
  const cash = new CashMovementService(db, session)
  const accounts = new CashAccountService(db, session)
  const payments = new InvoicePaymentService(db, session)
  const customer = 1
  const supplier = Number(
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Rapor tedarikçi', 'SUPPLIER')").run()
      .lastInsertRowid
  )
  const product = 1

  const sell = (date: string, unitPrice: number, discountAmount = 0): number =>
    invoices.create({
      type: 'SALES',
      accountPartyId: customer,
      issueDate: date,
      items: [{ productId: product, quantity: 1, unitPrice, vatRate: 20, discountAmount }]
    }).id
  const buy = (date: string, unitPrice: number, vatRate: 0 | 1 | 10 | 20 = 20): number =>
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: supplier,
      issueDate: date,
      items: [{ productId: product, quantity: 5, unitPrice, vatRate }]
    }).id

  buy('2026-10-03', 8_000, 10)
  sell('2026-10-15', 12_345)
  sell('2026-10-31', 20_000, 2_500)
  const s4 = sell('2026-11-01', 30_000)
  const s5 = sell('2026-11-20', 7_000)
  invoices.cancel({ id: s5 })
  buy('2026-11-30', 4_000)
  sell('2026-12-01', 15_000)
  sell('2026-12-19', 9_999)
  invoices.createDraft({
    type: 'SALES',
    accountPartyId: customer,
    issueDate: '2026-12-10',
    items: [{ productId: product, quantity: 1, unitPrice: 99_000, vatRate: 20 }]
  })

  const kasa = 1
  const banka = 2
  payments.payInvoice({ invoiceId: s4, cashAccountId: banka, amount: 10_000, date: '2026-11-05' })
  cash.createCollection({
    accountPartyId: customer,
    cashAccountId: kasa,
    amount: 6_000,
    date: '2026-10-31'
  })
  cash.createPayment({
    accountPartyId: supplier,
    cashAccountId: banka,
    amount: 3_000,
    date: '2026-11-30'
  })
  cash.transferBetweenAccounts({
    fromAccountId: banka,
    toAccountId: kasa,
    amount: 2_000,
    date: '2026-12-01'
  })
  cash.transferBetweenAccounts({
    fromAccountId: kasa,
    toAccountId: banka,
    amount: 500,
    date: '2026-10-20'
  })
  // Dönem içinde (Kasım) açılan eksi bakiyeli hesap; açılış giriş sayılmaz.
  vi.setSystemTime(new Date('2026-11-10T09:00:00Z'))
  accounts.create(
    input('cash-account:create', {
      code: '',
      name: 'Kredi kartı hesabı',
      type: 'BANK',
      bankName: '',
      iban: '',
      accountNumber: '',
      openingBalance: -4_000
    })
  )
  vi.setSystemTime(NOW)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
  vi.useRealTimers()
})

const RANGES = {
  october: { startDate: '2026-10-01', endDate: '2026-10-31' },
  november: { startDate: '2026-11-01', endDate: '2026-11-30' },
  december: { startDate: '2026-12-01', endDate: '2026-12-31' },
  quarter: { startDate: '2026-10-01', endDate: '2026-12-31' },
  custom: { startDate: '2026-10-31', endDate: '2026-11-05' }
} as const

describe('Raporlar ↔ hareket kayıtları', () => {
  it.each(Object.entries(RANGES))(
    '%s: gelir, gider, fark, KDV ve nakit ham satırlarla aynı',
    (_, range) => {
      const r = reports.getPeriodReport(range)
      const e = expected(range.startDate, range.endDate)
      expect(r.income).toEqual(e.income)
      expect(r.expense).toEqual(e.expense)
      expect(r.profit).toBe(e.income.net - e.expense.net)
      expect(r.vat).toEqual({
        collected: e.income.vat,
        paid: e.expense.vat,
        net: e.income.vat - e.expense.vat
      })
      expect(r.cash).toMatchObject(e.cash)
      // Hesap satırları toplamı = rapor toplamı; her hesap kendi içinde denk.
      for (const key of ['opening', 'openingEntries', 'inflow', 'outflow', 'closing'] as const) {
        expect(sum(r.cash.accounts.map((a) => a[key]))).toBe(r.cash[key])
      }
      for (const a of r.cash.accounts) {
        expect(a.closing).toBe(
          a.opening + a.openingEntries + a.inflow - a.outflow + a.transferIn - a.transferOut
        )
      }
      expect(sum(r.cash.accounts.map((a) => a.transferIn - a.transferOut))).toBe(0)
    }
  )

  it('bugüne kadarki dönem sonu = hesap kartı bakiyeleri', () => {
    const r = reports.getPeriodReport({ startDate: '2026-01-01', endDate: '2026-12-31' })
    const cards = all<{ id: number; balance: number }>('SELECT id, balance FROM CashAccount')
    for (const c of cards) {
      expect(r.cash.accounts.find((a) => a.accountId === c.id)?.closing).toBe(c.balance)
    }
  })
})

describe('tarih aralığı değişince değerler doğru güncellenir', () => {
  const parts = (): PeriodReport[] =>
    [RANGES.october, RANGES.november, RANGES.december].map((r) => reports.getPeriodReport(r))

  it('ardışık ayların gelir, gider, KDV, giriş ve çıkış toplamı üç aylık rapora eşittir', () => {
    const months = parts()
    const quarter = reports.getPeriodReport(RANGES.quarter)
    const total = (pick: (r: PeriodReport) => number): number => sum(months.map(pick))
    expect(total((r) => r.income.net)).toBe(quarter.income.net)
    expect(total((r) => r.income.invoiceCount)).toBe(quarter.income.invoiceCount)
    expect(total((r) => r.expense.gross)).toBe(quarter.expense.gross)
    expect(total((r) => r.profit)).toBe(quarter.profit)
    expect(total((r) => r.vat.net)).toBe(quarter.vat.net)
    expect(total((r) => r.cash.inflow)).toBe(quarter.cash.inflow)
    expect(total((r) => r.cash.outflow)).toBe(quarter.cash.outflow)
    expect(total((r) => r.cash.openingEntries)).toBe(quarter.cash.openingEntries)
  })

  it('bir ayın dönem sonu, sonraki ayın dönem başıdır (hesap bazında da)', () => {
    const [oct, nov, dec] = parts()
    if (!oct || !nov || !dec) throw new Error('rapor yok')
    expect(nov.cash.opening).toBe(oct.cash.closing)
    expect(dec.cash.opening).toBe(nov.cash.closing)
    for (const a of dec.cash.accounts) {
      expect(a.opening).toBe(nov.cash.accounts.find((b) => b.accountId === a.accountId)?.closing)
    }
  })

  it('farklı aralıklar farklı sonuç verir; sınır günü iki tarafta da doğru sayılır', () => {
    const oct = reports.getPeriodReport(RANGES.october)
    const custom = reports.getPeriodReport(RANGES.custom)
    // 31 Ekim satışı hem Ekim'de hem 31.10–05.11 aralığında; 1 Kasım satışı yalnızca ikincisinde.
    const octLast = expected('2026-10-31', '2026-10-31').income.net
    const novFirst = expected('2026-11-01', '2026-11-01').income.net
    expect(custom.income.net).toBe(octLast + novFirst)
    expect(oct.income.net).not.toBe(custom.income.net)
    expect(octLast).toBeGreaterThan(0)
    expect(novFirst).toBeGreaterThan(0)
  })
})

describe('dışa aktarılan rapor ekrandakiyle aynıdır', () => {
  it('CSV satırları ekrandaki rapor rakamlarını ve tüm hesapları içerir', async () => {
    const file = join(dir, 'rapor.csv')
    const exportService = new ExportService(db, session, {
      exporters: createListExporters({
        accountParties: new AccountPartyService(db, session),
        products: new ProductService(db, session),
        reports,
        aging: new AgingService(db, session),
        cashflow: new CashflowService(db, session),
        cashDay: new CashDayService(db, session),
        auditLog: new AuditLogService(db, session)
      }),
      chooseSavePath: () => Promise.resolve(file)
    })
    const range = RANGES.quarter
    const r = reports.getPeriodReport(range)
    const result = await exportService.exportList({
      list: 'period-report',
      format: 'csv',
      filters: range
    })
    // 16 özet satırı + hesap başına 7 satır.
    expect(result).toMatchObject({ status: 'saved', rowCount: 16 + 7 * r.cash.accounts.length })
    const csv = readFileSync(file).subarray(3).toString('utf8')
    const tl = (c: number): string => {
      const abs = Math.abs(c)
      return `${c < 0 ? '-' : ''}${String(Math.floor(abs / 100))},${String(abs % 100).padStart(2, '0')}`
    }
    expect(csv).toContain(
      `Gelir;Satış (KDV hariç);${tl(r.income.net)};${String(r.income.invoiceCount)}`
    )
    expect(csv).toContain(`Gider;Alış (KDV dahil);${tl(r.expense.gross)};`)
    expect(csv).toContain(`Nakit (toplam);Dönem sonu;${tl(r.cash.closing)};`)
    for (const a of r.cash.accounts) expect(csv).toContain(`: ${a.name}`)
  })
})
