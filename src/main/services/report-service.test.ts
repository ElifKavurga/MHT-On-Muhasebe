import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { CashAccountPeriod } from '@shared/schemas/report'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashMovementService } from './cash-movement-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/** S6-A2.2: dönem raporu sorguları (gelir, gider, fark, KDV, hesap bazında nakit). */

let db: Database.Database
let session: SessionStore
let service: ReportService
let invoices: InvoiceService
let cash: CashMovementService

const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1
const BANKA = 2
const FEB = { startDate: '2026-02-01', endDate: '2026-02-28' }

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi B', 'SUPPLIER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Ana kasa', 'CASH')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Banka', 'BANK')").run()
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
  date: string,
  unitPrice: number,
  discountAmount = 0
): number =>
  invoices.create({
    type,
    accountPartyId: type === 'SALES' ? CUSTOMER : SUPPLIER,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20, discountAmount }]
  }).id

/** Açılış bakiyesi hareketi (hesap kartı oluşturulurken yazılanla aynı biçim). */
const opening = (account: number, amount: number, date: string): void => {
  db.prepare(
    'INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (?, ?, ?, ?, 1)'
  ).run(account, amount >= 0 ? 'IN' : 'OUT', Math.abs(amount), date)
}

const account = (r: { cash: { accounts: CashAccountPeriod[] } }, id: number): CashAccountPeriod => {
  const found = r.cash.accounts.find((a) => a.accountId === id)
  if (!found) throw new Error(`hesap yok: ${String(id)}`)
  return found
}

describe('getPeriodReport: gelir, gider, fark', () => {
  it('veri yokken tutarlar sıfır, rapor boş; hesaplar yine listelenir', () => {
    const r = service.getPeriodReport(FEB)
    expect(r.income).toEqual({ net: 0, vat: 0, gross: 0, invoiceCount: 0 })
    expect(r.expense).toEqual({ net: 0, vat: 0, gross: 0, invoiceCount: 0 })
    expect(r.profit).toBe(0)
    expect(r.isEmpty).toBe(true)
    expect(r.cash.accounts.map((a) => a.name)).toEqual(['Banka', 'Ana kasa'])
  })

  it('gelir onaylı satış, gider onaylı alış; KDV hariç/dahil ve adet; dönem sınırları dahil', () => {
    invoice('SALES', '2026-01-31', 99_000) // dönem dışı
    invoice('SALES', '2026-02-01', 10_000)
    invoice('SALES', '2026-02-28', 5_000)
    invoice('SALES', '2026-03-01', 99_000) // dönem dışı
    invoice('PURCHASE', '2026-02-10', 4_000)
    const r = service.getPeriodReport(FEB)
    expect(r.income).toEqual({ net: 15_000, vat: 3_000, gross: 18_000, invoiceCount: 2 })
    expect(r.expense).toEqual({ net: 4_000, vat: 800, gross: 4_800, invoiceCount: 1 })
    expect(r.isEmpty).toBe(false)
  })

  it('fark KDV hariç tutarlardan hesaplanır; KDV durumu ayrıca verilir', () => {
    invoice('SALES', '2026-02-02', 10_000) // 10.000 + 2.000 KDV
    invoice('PURCHASE', '2026-02-03', 15_000) // 15.000 + 3.000 KDV
    const r = service.getPeriodReport(FEB)
    expect(r.profit).toBe(10_000 - 15_000)
    expect(r.vat).toEqual({ collected: 2_000, paid: 3_000, net: -1_000 })
  })

  it('iskonto düşülmüş net tutar kullanılır', () => {
    invoice('SALES', '2026-02-02', 10_000, 1_000)
    expect(service.getPeriodReport(FEB).income).toMatchObject({ net: 9_000, gross: 10_800 })
  })

  it('iptal ve taslak faturalar sayılmaz', () => {
    invoice('SALES', '2026-02-02', 10_000)
    const cancelled = invoice('SALES', '2026-02-03', 7_000)
    invoices.cancel({ id: cancelled })
    invoices.createDraft({
      type: 'PURCHASE',
      accountPartyId: SUPPLIER,
      issueDate: '2026-02-04',
      items: [{ productId: 1, quantity: 1, unitPrice: 50_000, vatRate: 20 }]
    })
    const r = service.getPeriodReport(FEB)
    expect(r.income.invoiceCount).toBe(1)
    expect(r.income.net).toBe(10_000)
    expect(r.expense.invoiceCount).toBe(0)
  })
})

describe('getPeriodReport: nakit', () => {
  it('dönem başı = öncesindeki tüm hareketler (açılış ve virman dahil); dönem içi ayrıştırılır', () => {
    opening(KASA, 10_000, '2026-01-01')
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 2_000,
      date: '2026-01-15'
    })
    cash.transferBetweenAccounts({
      fromAccountId: KASA,
      toAccountId: BANKA,
      amount: 3_000,
      date: '2026-01-20'
    })
    // Şubat
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 5_000,
      date: '2026-02-05'
    })
    cash.createPayment({
      accountPartyId: SUPPLIER,
      cashAccountId: BANKA,
      amount: 1_000,
      date: '2026-02-06'
    })
    cash.transferBetweenAccounts({
      fromAccountId: BANKA,
      toAccountId: KASA,
      amount: 500,
      date: '2026-02-07'
    })
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 9_999,
      date: '2026-03-01'
    })

    const r = service.getPeriodReport(FEB)
    expect(account(r, KASA)).toMatchObject({
      opening: 10_000 + 2_000 - 3_000,
      openingEntries: 0,
      inflow: 5_000,
      outflow: 0,
      transferIn: 500,
      transferOut: 0,
      closing: 9_000 + 5_000 + 500
    })
    expect(account(r, BANKA)).toMatchObject({
      opening: 3_000,
      inflow: 0,
      outflow: 1_000,
      transferIn: 0,
      transferOut: 500,
      closing: 3_000 - 1_000 - 500
    })
    // Toplamda virman yok; dönem sonu = dönem başı + giriş - çıkış.
    expect(r.cash).toMatchObject({
      opening: 12_000,
      inflow: 5_000,
      outflow: 1_000,
      closing: 16_000
    })
    expect(r.cash.closing).toBe(
      r.cash.opening + r.cash.openingEntries + r.cash.inflow - r.cash.outflow
    )
  })

  it('dönem içinde açılan hesabın açılış bakiyesi ayrı gösterilir, giriş sayılmaz', () => {
    opening(BANKA, -2_000, '2026-02-10')
    const r = service.getPeriodReport(FEB)
    expect(account(r, BANKA)).toMatchObject({
      opening: 0,
      openingEntries: -2_000,
      inflow: 0,
      outflow: 0,
      closing: -2_000
    })
    expect(r.cash).toMatchObject({ openingEntries: -2_000, inflow: 0, closing: -2_000 })
    expect(r.isEmpty).toBe(false)
  })

  it('dönem sonu bakiyesi o güne kadarki tüm hareketlerin toplamıdır; bugünkü kart bakiyesiyle aynı', () => {
    opening(KASA, 4_000, '2026-01-01')
    cash.createCollection({
      accountPartyId: CUSTOMER,
      cashAccountId: KASA,
      amount: 1_500,
      date: '2026-02-05'
    })
    cash.transferBetweenAccounts({
      fromAccountId: KASA,
      toAccountId: BANKA,
      amount: 700,
      date: '2026-02-06'
    })
    db.prepare('UPDATE CashAccount SET balance = balance + 4000 WHERE id = ?').run(KASA)
    const r = service.getPeriodReport({ startDate: '2026-02-01', endDate: '2026-12-31' })
    const balances = db.prepare('SELECT id, balance FROM CashAccount').all() as {
      id: number
      balance: number
    }[]
    for (const b of balances) expect(account(r, b.id).closing).toBe(b.balance)
  })

  it('pasif hesap da listelenir', () => {
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = ?').run(BANKA)
    expect(account(service.getPeriodReport(FEB), BANKA).isActive).toBe(false)
  })

  it('yalnızca virman varsa rapor boş değildir; gelir/gider yine sıfır', () => {
    opening(KASA, 1_000, '2026-01-01')
    cash.transferBetweenAccounts({
      fromAccountId: KASA,
      toAccountId: BANKA,
      amount: 100,
      date: '2026-02-03'
    })
    const r = service.getPeriodReport(FEB)
    expect(r.isEmpty).toBe(false)
    expect(r.cash).toMatchObject({ inflow: 0, outflow: 0, closing: 1_000 })
  })
})

describe('getPeriodReport: kanal ve oturum', () => {
  it('ters aralık alan hatasıyla, fazla alan doğrulama hatasıyla reddedilir', async () => {
    const run = createIpcHandler('report:get-period', (r) => service.getPeriodReport(r))
    const reversed = await run({ startDate: '2026-02-10', endDate: '2026-02-01' })
    expect(reversed).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    if (!reversed.ok) expect(reversed.fieldErrors?.['endDate']).toBeDefined()
    expect(await run({ ...FEB, x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run(FEB)).toMatchObject({ ok: true, data: { startDate: '2026-02-01' } })
  })

  it('oturum yoksa reddeder', async () => {
    session.end()
    expect(() => service.getPeriodReport(FEB)).toThrow(AppError)
    const run = createIpcHandler('report:get-period', (r) => service.getPeriodReport(r))
    const result = await run(FEB)
    if (!result.ok) expect(result.code).toBe(AppErrorCode.UNAUTHORIZED)
    expect(result.ok).toBe(false)
  })
})
