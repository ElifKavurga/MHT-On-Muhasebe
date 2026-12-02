import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { CashMovementService } from './cash-movement-service'
import { IncomeExpenseService } from './income-expense-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/**
 * S7-A3.3: iade ve fatura dışı gelir/gider birlikte, stok, cari, kasa ve rapor tutarlılığı. Her
 * değişmez, ham tablolardan bağımsız olarak yeniden hesaplanır (servisin kendi toplamına bakılmaz).
 */

let db: Database.Database
let invoices: InvoiceService
let cash: CashMovementService
let other: IncomeExpenseService
let reports: ReportService

const CUSTOMER = 1
const SUPPLIER = 2
const PRODUCT = 1
const CASH = 1
const BANK = 2
const ALL = { startDate: '2000-01-01', endDate: '2099-12-31' }

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, 0)')
  acc.run('Kasa', 'CASH')
  acc.run('Banka', 'BANK')
  const session = new SessionStore()
  session.start(1, 'elif')
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
  other = new IncomeExpenseService(db, session)
  reports = new ReportService(db, session)
})
afterEach(() => {
  db.close()
})

const num = (sql: string, ...args: unknown[]): number =>
  (db.prepare(sql).get(...args) as { v: number | null }).v ?? 0

function giveBack(sourceId: number, quantity: number): number {
  const item = invoices.getById({ id: sourceId }).items[0]
  if (!item) throw new Error('kalem yok')
  return invoices.createReturn({
    sourceInvoiceId: sourceId,
    issueDate: '2026-03-12',
    description: '',
    items: [{ sourceItemId: item.id, quantity }]
  }).id
}

/** Senaryo: alış, satış, kısmi iadeler (biri iptal), alış iadesi, tahsilat, gelir/gider (biri iptal). */
function scenario(): void {
  const buy = invoices.create({
    type: 'PURCHASE',
    accountPartyId: SUPPLIER,
    issueDate: '2026-03-01',
    items: [{ productId: PRODUCT, quantity: 6, unitPrice: 5_000, vatRate: 20 }]
  })
  const sell = invoices.create({
    type: 'SALES',
    accountPartyId: CUSTOMER,
    issueDate: '2026-03-02',
    items: [{ productId: PRODUCT, quantity: 4, unitPrice: 8_000, vatRate: 20 }]
  })
  giveBack(sell.id, 1)
  const cancelled = giveBack(sell.id, 1)
  invoices.cancel({ id: cancelled })
  giveBack(buy.id, 2)
  cash.createCollection({
    accountPartyId: CUSTOMER,
    cashAccountId: CASH,
    amount: 10_000,
    date: '2026-03-15',
    description: ''
  })
  const base = { date: '2026-03-10', documentNo: '', description: '' }
  other.create({
    ...base,
    type: 'INCOME',
    category: 'Faiz geliri',
    amount: 1_000,
    cashAccountId: BANK
  })
  other.create({ ...base, type: 'EXPENSE', category: 'Kira', amount: 400, cashAccountId: CASH })
  const gone = other.create({
    ...base,
    type: 'EXPENSE',
    category: 'Banka masrafı',
    amount: 300,
    cashAccountId: CASH
  })
  other.cancel({ id: gone.id })
}

describe('iade + gelir/gider: tutarlılık', () => {
  it('stok bakiyesi stok hareketlerinin net toplamıdır ve beklenen değerdir', () => {
    scenario()
    const stock = num('SELECT stock_quantity AS v FROM Product WHERE id = ?', PRODUCT)
    const moved = num(
      `SELECT SUM(CASE type WHEN 'IN' THEN quantity ELSE -quantity END) AS v
         FROM StockMovement WHERE product_id = ?`,
      PRODUCT
    )
    expect(stock).toBe(100 + moved)
    // 100 + 6 alış - 4 satış + 1 satış iadesi (2. iade iptal) - 2 alış iadesi
    expect(stock).toBe(101)
  })

  it('cari bakiyesi cari hareketlerin net toplamıdır; iade ve iptal dahil', () => {
    scenario()
    for (const [id, expected] of [
      [CUSTOMER, 38_400 - 9_600 - 10_000], // satış - iade - tahsilat
      [SUPPLIER, -(6 * 5_000 * 1.2) + 2 * 5_000 * 1.2] // alış alacağı - alış iadesi
    ] as const) {
      const bal = db
        .prepare('SELECT borc_bakiye - alacak_bakiye AS v FROM AccountParty WHERE id = ?')
        .get(id) as { v: number }
      const sum = num(
        'SELECT SUM(debit_amount - credit_amount) AS v FROM AccountMovement WHERE account_party_id = ?',
        id
      )
      expect(bal.v).toBe(sum)
      expect(sum).toBe(expected)
    }
  })

  it('kasa/banka bakiyesi nakit hareketlerinin net toplamıdır; iptal ters hareketle geri alınır', () => {
    scenario()
    const sum = (id: number): number =>
      num(
        `SELECT SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END) AS v
           FROM CashMovement WHERE cash_account_id = ?`,
        id
      )
    const bal = (id: number): number => num('SELECT balance AS v FROM CashAccount WHERE id = ?', id)
    expect(bal(CASH)).toBe(sum(CASH))
    expect(bal(BANK)).toBe(sum(BANK))
    expect(bal(CASH)).toBe(10_000 - 400) // tahsilat - gider; iptal edilen gider net 0
    expect(bal(BANK)).toBe(1_000)
    // İptal edilen gider silinmedi: kayıt + iki hareket (asıl ve ters) duruyor.
    expect(num("SELECT COUNT(*) AS v FROM IncomeExpense WHERE status = 'CANCELLED'")).toBe(1)
    expect(num('SELECT COUNT(*) AS v FROM CashMovement WHERE income_expense_id IS NOT NULL')).toBe(
      4
    )
  })

  it('dönem raporu: iade gelir/gideri düşer, fatura dışı kalemler farka girer, nakit bakiyelerle uyumlu', () => {
    scenario()
    const r = reports.getPeriodReport(ALL)
    expect(r.income).toMatchObject({ net: 3 * 8_000, vat: 3 * 1_600, invoiceCount: 1 })
    expect(r.expense).toMatchObject({ net: 4 * 5_000, vat: 4 * 1_000, invoiceCount: 1 })
    expect(r.other).toEqual({ income: 1_000, expense: 400, incomeCount: 1, expenseCount: 1 })
    expect(r.profit).toBe(r.income.net - r.expense.net + r.other.income - r.other.expense)
    expect(r.profit).toBe(4_600)
    expect(r.vat.net).toBe(r.vat.collected - r.vat.paid)
    expect(r.cash.closing).toBe(num('SELECT SUM(balance) AS v FROM CashAccount'))
    // Dar dönem: yalnızca 10 Mart'taki fatura dışı kayıtlar (iptal edilen sayılmaz).
    const day = reports.getPeriodReport({ startDate: '2026-03-10', endDate: '2026-03-10' })
    expect(day.other).toMatchObject({ income: 1_000, expense: 400 })
    expect(day.income.invoiceCount + day.expense.invoiceCount).toBe(0)
  })
})
