import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { CASH_DAY_IN_KINDS, CASH_DAY_KINDS } from '@shared/schemas/cash-day'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashAccountService } from './cash-account-service'
import { CashDayService } from './cash-day-service'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

/**
 * S6-A5.3 / FR-35: gün sonu kasa raporu. Gün sonu bakiyesi hesabın hareketlerden türeyen bakiyesiyle
 * (o güne kadarki tüm hareketler; bugün için kayıtlı hesap bakiyesi) aynıdır.
 */

let db: Database.Database
let session: SessionStore
let cash: CashMovementService
let service: CashDayService
const CUSTOMER = 1
const SUPPLIER = 2
const KASA = 1
const BANKA = 2
const DAY = '2026-11-20'

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Faturalı müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Banka', 'BANK')").run()
  db.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
  db.prepare("INSERT INTO Setting (key, value) VALUES ('allow_negative_stock', '1')").run()
  session = new SessionStore()
  session.start(1, 'elif')
  cash = new CashMovementService(db, session)
  service = new CashDayService(db, session)
  // Açılış: kasa 1.000,00 (01.11), banka 5.000,00 (01.11).
  const opening = db.prepare(
    "INSERT INTO CashMovement (cash_account_id, type, amount, date, is_opening) VALUES (?, 'IN', ?, '2026-11-01', 1)"
  )
  opening.run(KASA, 100_000)
  opening.run(BANKA, 500_000)
  db.prepare('UPDATE CashAccount SET balance = CASE id WHEN 1 THEN 100000 ELSE 500000 END').run()
})
afterEach(() => {
  db.close()
})

/** Carisi olmayan giriş/çıkış (ör. eski kayıt); bakiye de güncellenir. */
function otherMovement(accountId: number, type: 'IN' | 'OUT', amount: number, date: string): void {
  db.prepare(
    'INSERT INTO CashMovement (cash_account_id, type, amount, date, description) VALUES (?, ?, ?, ?, ?)'
  ).run(accountId, type, amount, date, 'Elle')
  db.prepare('UPDATE CashAccount SET balance = balance + ? WHERE id = ?').run(
    type === 'IN' ? amount : -amount,
    accountId
  )
}

/** Gün öncesi, gün içi ve gün sonrası hareketlerle örnek senaryo. */
function scenario(): void {
  cash.createCollection({
    accountPartyId: CUSTOMER,
    cashAccountId: KASA,
    amount: 20_000,
    date: '2026-11-10'
  })
  // Gün içi:
  cash.createCollection({
    accountPartyId: CUSTOMER,
    cashAccountId: KASA,
    amount: 30_000,
    date: DAY
  })
  cash.createPayment({ accountPartyId: SUPPLIER, cashAccountId: KASA, amount: 12_000, date: DAY })
  cash.transferBetweenAccounts({
    fromAccountId: KASA,
    toAccountId: BANKA,
    amount: 50_000,
    date: DAY
  })
  otherMovement(KASA, 'IN', 1_500, DAY)
  otherMovement(BANKA, 'OUT', 700, DAY)
  const invoice = new InvoiceService(db, session).create({
    type: 'SALES',
    accountPartyId: 3,
    issueDate: '2026-11-15',
    dueDate: null,
    items: [{ productId: 1, quantity: 1, unitPrice: 9_000, vatRate: 0 }]
  }).id
  new InvoicePaymentService(db, session).payInvoice({
    invoiceId: invoice,
    cashAccountId: BANKA,
    amount: 9_000,
    date: DAY
  })
  // Sonra:
  cash.createCollection({
    accountPartyId: CUSTOMER,
    cashAccountId: KASA,
    amount: 4_000,
    date: '2026-11-21'
  })
}

describe('gün sonu kasa raporu', () => {
  it('tek hesap: gün başı, tür kırılımı, gün sonu; diğer günler sayılmaz', () => {
    scenario()
    const r = service.getDayEnd({ date: DAY, cashAccountId: KASA })
    expect(r.accounts).toHaveLength(1)
    expect(r.totals).toMatchObject({
      opening: 120_000, // açılış 1.000 + 10.11 tahsilat 200
      inflow: 31_500,
      outflow: 62_000,
      closing: 120_000 + 31_500 - 62_000,
      movementCount: 4
    })
    expect(r.totals.breakdown).toMatchObject({
      COLLECTION: 30_000,
      OTHER_IN: 1_500,
      PAYMENT: 12_000,
      TRANSFER_OUT: 50_000,
      TRANSFER_IN: 0
    })
    expect(r.movements.map((m) => [m.kind, m.runningBalance])).toEqual([
      ['COLLECTION', 150_000],
      ['PAYMENT', 138_000],
      ['TRANSFER_OUT', 88_000],
      ['OTHER_IN', 89_500]
    ])
    expect(r.movements[0]?.partyName).toBe('Müşteri')
    expect(r.movements[2]?.counterpartAccountName).toBe('Banka')
  })

  it('tüm hesaplar: hesap satırları toplamı = toplam; fatura tahsilatı ve virman girişi', () => {
    scenario()
    const r = service.getDayEnd({ date: DAY, cashAccountId: null })
    const bank = r.accounts.find((a) => a.accountId === BANKA)
    expect(bank).toMatchObject({
      opening: 500_000,
      inflow: 59_000,
      outflow: 700,
      closing: 558_300
    })
    expect(bank?.breakdown).toMatchObject({
      TRANSFER_IN: 50_000,
      COLLECTION: 9_000,
      OTHER_OUT: 700
    })
    for (const key of ['opening', 'inflow', 'outflow', 'closing', 'movementCount'] as const) {
      expect(r.totals[key]).toBe(r.accounts.reduce((s, a) => s + a[key], 0))
    }
    for (const kind of CASH_DAY_KINDS) {
      expect(r.totals.breakdown[kind]).toBe(r.accounts.reduce((s, a) => s + a.breakdown[kind], 0))
    }
    // Virman toplamı değiştirmez: iki tarafı eşit.
    expect(r.totals.breakdown.TRANSFER_IN).toBe(r.totals.breakdown.TRANSFER_OUT)
    // Giriş/çıkış = kırılım toplamları.
    const sumKinds = (incoming: boolean): number =>
      CASH_DAY_KINDS.filter((k) => CASH_DAY_IN_KINDS.includes(k) === incoming).reduce(
        (s, k) => s + r.totals.breakdown[k],
        0
      )
    expect(r.totals.inflow).toBe(sumKinds(true))
    expect(r.totals.outflow).toBe(sumKinds(false))
    expect(r.movements).toHaveLength(7)
  })

  it('gün sonu = hesabın hareketlerden türeyen bakiyesi; son günde kayıtlı bakiye ve hesap listesi', () => {
    scenario()
    const derived = (id: number, date: string): number =>
      (
        db
          .prepare(
            "SELECT COALESCE(SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END), 0) AS n FROM CashMovement WHERE cash_account_id = ? AND date <= ?"
          )
          .get(id, date) as { n: number }
      ).n
    for (const date of [
      '2026-10-31',
      '2026-11-01',
      '2026-11-10',
      DAY,
      '2026-11-21',
      '2026-12-31'
    ]) {
      const r = service.getDayEnd({ date, cashAccountId: null })
      for (const a of r.accounts) expect(a.closing).toBe(derived(a.accountId, date))
    }
    const last = service.getDayEnd({ date: '2026-12-31', cashAccountId: null })
    const listed = new CashAccountService(db, session).list({ page: 1, pageSize: 50 }).items
    for (const a of last.accounts) {
      expect(a.closing).toBe(listed.find((l) => l.id === a.accountId)?.balance)
    }
  })

  it('ardışık günler birbirine bağlanır ve dönem raporunun hesap satırıyla aynı', () => {
    scenario()
    const before = service.getDayEnd({ date: '2026-11-19', cashAccountId: null })
    const day = service.getDayEnd({ date: DAY, cashAccountId: null })
    expect(day.totals.opening).toBe(before.totals.closing)
    const period = new ReportService(db, session).getPeriodReport({ startDate: DAY, endDate: DAY })
    for (const a of day.accounts) {
      const p = period.cash.accounts.find((x) => x.accountId === a.accountId)
      expect(p?.opening).toBe(a.opening)
      expect(p?.closing).toBe(a.closing)
      expect(p?.transferIn).toBe(a.breakdown.TRANSFER_IN)
      expect(p?.transferOut).toBe(a.breakdown.TRANSFER_OUT)
    }
  })

  it('açılış hareketi o gün açılış türünde; eksi açılış çıkış', () => {
    const r = service.getDayEnd({ date: '2026-11-01', cashAccountId: null })
    expect(r.totals).toMatchObject({ opening: 0, inflow: 600_000, closing: 600_000 })
    expect(r.totals.breakdown.OPENING_IN).toBe(600_000)
    const created = new CashAccountService(db, session).create({
      name: 'Eksi POS',
      type: 'POS',
      code: '',
      bankName: '',
      iban: '',
      accountNumber: '',
      openingBalance: -2_500
    })
    const today = db
      .prepare('SELECT date FROM CashMovement WHERE cash_account_id = ?')
      .get(created.id) as { date: string }
    const pos = service.getDayEnd({ date: today.date, cashAccountId: created.id })
    expect(pos.totals).toMatchObject({ opening: 0, outflow: 2_500, closing: -2_500 })
    expect(pos.movements[0]?.kind).toBe('OPENING_OUT')
  })

  it('tüm hesaplarda pasif hesap yalnızca bakiyesi veya hareketi varsa; tek seçilirse her zaman', () => {
    db.prepare(
      "INSERT INTO CashAccount (name, type, is_active) VALUES ('Eski kasa', 'CASH', 0)"
    ).run()
    const all = service.getDayEnd({ date: DAY, cashAccountId: null })
    expect(all.accounts.map((a) => a.name)).not.toContain('Eski kasa')
    otherMovement(3, 'IN', 100, '2026-11-02')
    expect(
      service.getDayEnd({ date: DAY, cashAccountId: null }).accounts.map((a) => a.name)
    ).toContain('Eski kasa')
    expect(service.getDayEnd({ date: DAY, cashAccountId: 3 }).accounts[0]?.isActive).toBe(false)
  })

  it('hareketsiz gün: girişler sıfır, gün sonu = gün başı', () => {
    const r = service.getDayEnd({ date: '2026-11-15', cashAccountId: KASA })
    expect(r.movements).toEqual([])
    expect(r.totals).toMatchObject({ opening: 100_000, inflow: 0, outflow: 0, closing: 100_000 })
  })

  it('kanal: doğrulama, bulunamayan hesap ve oturum', async () => {
    const run = createIpcHandler('report:get-cash-day', (request) => service.getDayEnd(request))
    expect(await run({ date: DAY, cashAccountId: null })).toMatchObject({ ok: true })
    expect(await run({ date: '2026-02-30', cashAccountId: null })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await run({ date: DAY })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(await run({ date: DAY, cashAccountId: 99 })).toMatchObject({
      ok: false,
      code: AppErrorCode.NOT_FOUND
    })
    session.end()
    expect(() => service.getDayEnd({ date: DAY, cashAccountId: null })).toThrow(AppError)
    const denied = await run({ date: DAY, cashAccountId: null })
    if (!denied.ok) expect(denied.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})
