import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import type { AuditRecorder } from './audit-recorder'
import { CashMovementService } from './cash-movement-service'
import { DashboardService } from './dashboard-service'
import { ReportService } from './report-service'

let db: Database.Database
let session: SessionStore
let service: CashMovementService

const CASH = 1
const BANK = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'CUSTOMER')").run()
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, ?)')
  acc.run('Ana kasa', 'CASH', 10_000)
  acc.run('Banka', 'BANK', 500)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const balance = (id: number): number =>
  (db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as { balance: number })
    .balance
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('virman', () => {
  it('iki hesap bakiyesini ve iki nakit hareketini birlikte günceller', () => {
    const r = service.transferBetweenAccounts({
      fromAccountId: CASH,
      toAccountId: BANK,
      amount: 3_000,
      date: '2026-02-10'
    })
    expect(balance(CASH)).toBe(7_000)
    expect(balance(BANK)).toBe(3_500)
    expect(count('CashMovement')).toBe(2)
    expect(r.out).toMatchObject({
      cashAccountId: CASH,
      type: 'OUT',
      amount: 3_000,
      runningBalance: 7_000
    })
    expect(r.in).toMatchObject({
      cashAccountId: BANK,
      type: 'IN',
      amount: 3_000,
      runningBalance: 3_500
    })
    expect(r.out.accountPartyId).toBeNull()
    expect(r.out.description).toBe('Virman: Ana kasa -> Banka')
  })

  it('iki satır aynı transfer_ref değerini taşır, cariye dokunmaz', () => {
    service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 100 })
    const refs = db.prepare('SELECT DISTINCT transfer_ref AS r FROM CashMovement').all() as {
      r: string | null
    }[]
    expect(refs).toHaveLength(1)
    expect(refs[0]?.r).toBeTruthy()
    expect(count('AccountMovement')).toBe(0)
  })

  it('verilen açıklamayı korur', () => {
    const r = service.transferBetweenAccounts({
      fromAccountId: CASH,
      toAccountId: BANK,
      amount: 100,
      description: 'Banka yatırımı'
    })
    expect(r.out.description).toBe('Banka yatırımı')
    expect(r.in.description).toBe('Banka yatırımı')
  })

  it('çıkış hesabı bakiyesi eksiye düşebilir', () => {
    service.transferBetweenAccounts({ fromAccountId: BANK, toAccountId: CASH, amount: 2_000 })
    expect(balance(BANK)).toBe(-1_500)
    expect(balance(CASH)).toBe(12_000)
  })

  it('hareket toplamı bakiye farkıyla tutarlı kalır', () => {
    service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 1_234 })
    const repo = new CashMovementRepository(db)
    expect(repo.netMovement(CASH)).toBe(-1_234)
    expect(repo.netMovement(BANK)).toBe(1_234)
  })

  it('denetim kaydı CASH_TRANSFER yazar, tutarı yazmaz', () => {
    service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 4_321 })
    const rows = db
      .prepare("SELECT action, details FROM AuditLog WHERE action = 'CASH_TRANSFER'")
      .all() as {
      action: string
      details: string
    }[]
    expect(rows).toHaveLength(1)
    expect(rows[0]?.details).not.toContain('4321')
  })

  it('aynı hesaba, olmayan veya pasif hesaba virmanı reddeder; hiçbir şey yazılmaz', () => {
    expect(() =>
      service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: CASH, amount: 100 })
    ).toThrow()
    expect(() =>
      service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: 99, amount: 100 })
    ).toThrow(AppError)
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = ?').run(BANK)
    expect(() =>
      service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 100 })
    ).toThrow(AppError)
    expect(count('CashMovement')).toBe(0)
    expect(balance(CASH)).toBe(10_000)
  })

  it('sıfır, negatif ve kesirli tutarı reddeder', () => {
    for (const amount of [0, -5, 1.5]) {
      expect(() =>
        service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount })
      ).toThrow()
    }
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() =>
      service.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 100 })
    ).toThrow(AppError)
  })

  it('ortada hata olursa hareketler ve bakiyeler geri alınır', () => {
    const failing = new CashMovementService(
      db,
      session,
      new CashMovementRepository(db),
      new AccountMovementRepository(db),
      {
        recordAction: () => {
          throw new Error('zorlanmış hata')
        }
      } as unknown as AuditRecorder
    )
    expect(() =>
      failing.transferBetweenAccounts({ fromAccountId: CASH, toAccountId: BANK, amount: 3_000 })
    ).toThrow('zorlanmış hata')
    expect(count('CashMovement')).toBe(0)
    expect(balance(CASH)).toBe(10_000)
    expect(balance(BANK)).toBe(500)
  })
})

describe('virman raporlara ve ana sayfaya girmez', () => {
  it('tahsilat/ödeme toplamlarını ve son işlemleri etkilemez', () => {
    // Ana sayfa bakiyeyi hareketlerden türetir; kurulumdaki bakiyelerin açılış hareketleri.
    db.exec(
      `INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening)
       VALUES (${CASH}, 'IN', 10000, '2026-01-01', 1), (${BANK}, 'IN', 500, '2026-01-01', 1)`
    )
    service.transferBetweenAccounts({
      fromAccountId: CASH,
      toAccountId: BANK,
      amount: 3_000,
      date: '2026-02-10'
    })
    const reports = new ReportService(db, session)
    const r = reports.getPeriodReport({ startDate: '2026-01-01', endDate: '2026-12-31' })
    expect(r.cash.inflow).toBe(0)
    expect(r.cash.outflow).toBe(0)
    // Virman hesap bazında görünür ama toplamı değiştirmez.
    expect(r.cash.closing).toBe(r.cash.opening + r.cash.openingEntries)
    expect(new DashboardService(db, session).getRecentActivities().items).toEqual([])
    // Toplam kasa/banka varlığı virmanla değişmez.
    expect(new DashboardService(db, session).getSummaryStats().cashAssets).toBe(10_500)
  })
})

describe('cash-movement:transfer kanalı', () => {
  const run = (): ReturnType<typeof createIpcHandler<'cash-movement:transfer'>> =>
    createIpcHandler('cash-movement:transfer', (request) =>
      service.transferBetweenAccounts(request)
    )

  it('geçerli istekte iki hareket döner', async () => {
    const result = await run()({ fromAccountId: CASH, toAccountId: BANK, amount: 500 })
    expect(result).toMatchObject({
      ok: true,
      data: { out: { type: 'OUT' }, in: { type: 'IN' } }
    })
  })

  it('aynı hesapta alan hatası döner', async () => {
    const result = await run()({ fromAccountId: CASH, toAccountId: CASH, amount: 500 })
    expect(result).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    if (!result.ok) expect(result.fieldErrors?.['toAccountId']?.length).toBeGreaterThan(0)
  })

  it('eksik alan ve beklenmeyen alanı reddeder', async () => {
    expect(await run()({ fromAccountId: CASH })).toMatchObject({ ok: false })
    expect(
      await run()({ fromAccountId: CASH, toAccountId: BANK, amount: 5, extra: 1 })
    ).toMatchObject({ ok: false })
  })

  it('oturum yokken oturum hatası döner', async () => {
    session.end()
    const result = await run()({ fromAccountId: CASH, toAccountId: BANK, amount: 500 })
    expect(result).toMatchObject({ ok: false, code: AppErrorCode.UNAUTHORIZED })
  })
})
