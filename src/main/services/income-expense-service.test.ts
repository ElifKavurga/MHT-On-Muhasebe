import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { unusualExpenseRule } from '../notifications/rules/unusual-expense'
import { IncomeExpenseService } from './income-expense-service'
import { ReportService } from './report-service'

let db: Database.Database
let session: SessionStore
let service: IncomeExpenseService
let reports: ReportService

const CASH = 1
const BANK = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const acc = db.prepare(
    'INSERT INTO CashAccount (name, type, balance, is_active) VALUES (?, ?, ?, ?)'
  )
  acc.run('Ana kasa', 'CASH', 10_000, 1)
  acc.run('Banka', 'BANK', 500, 1)
  acc.run('Eski kasa', 'CASH', 0, 0)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new IncomeExpenseService(db, session)
  reports = new ReportService(db, session)
})
afterEach(() => {
  db.close()
})

const balance = (id: number): number =>
  (db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as { balance: number })
    .balance
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

const expense = (over: Record<string, unknown> = {}): Parameters<typeof service.create>[0] =>
  ({
    type: 'EXPENSE',
    category: 'Kira',
    amount: 2_500,
    date: '2026-12-05',
    cashAccountId: CASH,
    documentNo: 'M-1',
    description: 'Aralık kirası',
    ...over
  })

describe('kayıt', () => {
  it('gider hesaptan çıkar: kayıt + OUT hareketi + bakiye tek seferde', () => {
    const r = service.create(expense())
    expect(r).toMatchObject({ type: 'EXPENSE', amount: 2_500, status: 'ISSUED', documentNo: 'M-1' })
    expect(balance(CASH)).toBe(7_500)
    const m = db
      .prepare(
        'SELECT type, amount, income_expense_id AS link, account_party_id AS party FROM CashMovement'
      )
      .get() as { type: string; amount: number; link: number; party: number | null }
    expect(m).toEqual({ type: 'OUT', amount: 2_500, link: r.id, party: null })
  })

  it('gelir hesaba girer', () => {
    service.create(
      expense({ type: 'INCOME', category: 'Faiz geliri', cashAccountId: BANK, amount: 700 })
    )
    expect(balance(BANK)).toBe(1_200)
    expect((db.prepare('SELECT type FROM CashMovement').get() as { type: string }).type).toBe('IN')
  })

  it('kategori türe uygun olmalı; geçersiz girdi hiçbir şey yazmaz', () => {
    expect(() => service.create(expense({ category: 'Faiz geliri' }))).toThrow()
    expect(() => service.create(expense({ amount: 0 }))).toThrow()
    expect(() => service.create(expense({ amount: 10.5 }))).toThrow()
    expect(count('IncomeExpense')).toBe(0)
    expect(count('CashMovement')).toBe(0)
    expect(balance(CASH)).toBe(10_000)
  })

  it('bilinmeyen veya pasif hesap reddedilir ve hiçbir şey yazılmaz', () => {
    expect(() => service.create(expense({ cashAccountId: 99 }))).toThrow(AppError)
    expect(() => service.create(expense({ cashAccountId: 3 }))).toThrow(/pasif/)
    expect(count('IncomeExpense')).toBe(0)
    expect(count('CashMovement')).toBe(0)
  })

  it('oturum yoksa reddedilir', () => {
    session.end()
    try {
      service.create(expense())
      expect.unreachable()
    } catch (e) {
      expect((e as AppError).code).toBe(AppErrorCode.UNAUTHORIZED)
    }
  })

  it('denetim kaydı tutarsız yazılır', () => {
    service.create(expense())
    const a = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'INCOME_EXPENSE_CREATE'")
      .get() as {
      details: string
    }
    expect(a.details).toBe('gider')
  })
})

describe('iptal', () => {
  it('kayıt silinmez; ters hareket bakiyeyi geri getirir', () => {
    const r = service.create(expense())
    const c = service.cancel({ id: r.id })
    expect(c.status).toBe('CANCELLED')
    expect(balance(CASH)).toBe(10_000)
    expect(count('IncomeExpense')).toBe(1)
    expect(count('CashMovement')).toBe(2)
  })

  it('gelir iptali hesaptan çıkış yazar; ikinci iptal ve bilinmeyen kayıt reddedilir', () => {
    const r = service.create(expense({ type: 'INCOME', category: 'Kira geliri', amount: 900 }))
    service.cancel({ id: r.id })
    expect(balance(CASH)).toBe(10_000)
    expect(() => service.cancel({ id: r.id })).toThrow(/zaten iptal/)
    expect(() => service.cancel({ id: 99 })).toThrow(/bulunamadı/)
    expect(count('CashMovement')).toBe(2)
  })
})

describe('liste', () => {
  it('süzgeç ve toplamlar: iptal edilenler toplama girmez ama listede görünür', () => {
    service.create(expense({ date: '2026-12-01', amount: 1_000 }))
    const gone = service.create(expense({ date: '2026-12-02', amount: 4_000 }))
    service.create(
      expense({ type: 'INCOME', category: 'Faiz geliri', date: '2026-11-30', amount: 300 })
    )
    service.cancel({ id: gone.id })
    const all = service.list({})
    expect(all.items.map((i) => i.date)).toEqual(['2026-12-02', '2026-12-01', '2026-11-30'])
    expect(all.expenseTotal).toBe(1_000)
    expect(all.incomeTotal).toBe(300)
    const dec = service.list({ startDate: '2026-12-01', endDate: '2026-12-31', type: 'EXPENSE' })
    expect(dec.items).toHaveLength(2)
    expect(dec.incomeTotal).toBe(0)
  })
})

describe('dönem raporu ve uyarı kuralı', () => {
  it('fatura dışı gelir/gider farka girer; iptal edilen sayılmaz; nakit ile tutarlıdır', () => {
    service.create(expense({ type: 'INCOME', category: 'Faiz geliri', amount: 1_000 }))
    service.create(expense({ amount: 300 }))
    const gone = service.create(expense({ amount: 5_000 }))
    service.cancel({ id: gone.id })
    const r = reports.getPeriodReport({ startDate: '2026-12-01', endDate: '2026-12-31' })
    expect(r.other).toEqual({ income: 1_000, expense: 300, incomeCount: 1, expenseCount: 1 })
    expect(r.profit).toBe(700)
    expect(r.isEmpty).toBe(false)
    // Nakit: giriş 1.000 + iptalde dönen gider girişi; çıkış 300 + 5.000 (iptal ters kaydı bugün yazılır).
    expect(r.cash.inflow - r.cash.outflow + r.cash.opening).toBe(r.cash.closing)
    const other = reports.getPeriodReport({ startDate: '2026-01-01', endDate: '2026-11-30' })
    expect(other.other.income + other.other.expense).toBe(0)
  })

  it('sıra dışı gider kuralı fatura dışı gideri aylık toplama katar', () => {
    service.create(expense({ date: '2026-11-10', amount: 1_000 }))
    service.create(expense({ date: '2026-12-10', amount: 9_000 }))
    const gone = service.create(expense({ date: '2026-12-11', amount: 7_000 }))
    service.cancel({ id: gone.id })
    const data = unusualExpenseRule.load(db, { today: '2026-12-15', setting: () => null })
    expect(data.current).toBe(9_000)
    expect(data.previous.find((p) => p.month === '2026-11')?.total).toBe(1_000)
  })
})
