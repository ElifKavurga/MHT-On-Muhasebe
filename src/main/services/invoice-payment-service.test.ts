import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { PaymentRepository } from '../repositories/payment-repository'
import { AccountMovementService } from './account-movement-service'
import type { AuditRecorder } from './audit-recorder'
import { CashMovementService } from './cash-movement-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: InvoicePaymentService
let invoices: InvoiceService
let cashMovements: CashMovementService

const PARTY = 1
const CASH = 1
const BANK = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Karşı Taraf', 'BOTH')").run()
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, ?)')
  acc.run('Ana kasa', 'CASH', 50_000)
  acc.run('Banka', 'BANK', 0)
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoicePaymentService(db, session)
  invoices = new InvoiceService(db, session)
  cashMovements = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const invoice = (type: 'SALES' | 'PURCHASE', date: string, unitPrice: number): number =>
  invoices.create({
    type,
    accountPartyId: PARTY,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20 }]
  }).id

const remaining = (id: number): number | null => invoices.getById({ id }).remainingAmount
const balance = (id: number): number =>
  (db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as { balance: number })
    .balance
const party = (): { borc: number; alacak: number } =>
  db
    .prepare('SELECT borc_bakiye AS borc, alacak_bakiye AS alacak FROM AccountParty WHERE id = 1')
    .get() as { borc: number; alacak: number }
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('migration 010: Payment', () => {
  it('tablo, indeksler ve kısıtlar oluşur', () => {
    const indexes = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='Payment'")
        .all() as { name: string }[]
    ).map((r) => r.name)
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_payment_invoice',
        'idx_payment_cash_account',
        'idx_payment_date'
      ])
    )
    const bad =
      (type: string, amount: number, invoiceId = 1): (() => unknown) =>
      () =>
        db
          .prepare(
            "INSERT INTO Payment (invoice_id, cash_account_id, amount, type, date) VALUES (?, 1, ?, ?, '2026-01-01')"
          )
          .run(invoiceId, amount, type)
    invoice('SALES', '2026-02-01', 1_000)
    expect(bad('COLLECTION', 0)).toThrow()
    expect(bad('COLLECTION', -5)).toThrow()
    expect(bad('OTHER', 5)).toThrow()
    expect(bad('COLLECTION', 5, 99)).toThrow()
    expect(bad('COLLECTION', 5)).not.toThrow()
  })
})

describe('satış faturası tahsilatı', () => {
  it('tüm tabloları tek seferde yazar', () => {
    const id = invoice('SALES', '2026-02-01', 10_000) // 12.000
    const r = service.payInvoice({
      invoiceId: id,
      cashAccountId: CASH,
      amount: 5_000,
      date: '2026-02-03'
    })
    expect(r.payment).toMatchObject({
      type: 'COLLECTION',
      amount: 5_000,
      cashAccountName: 'Ana kasa'
    })
    expect(r.remainingAmount).toBe(7_000)
    expect(r.isFullyPaid).toBe(false)
    expect(count('Payment')).toBe(1)
    expect(balance(CASH)).toBe(55_000)
    expect(party()).toEqual({ borc: 7_000, alacak: 0 })
    const cm = db.prepare('SELECT type, amount, account_party_id AS p FROM CashMovement').all()
    expect(cm).toEqual([{ type: 'IN', amount: 5_000, p: PARTY }])
    const am = db
      .prepare(
        "SELECT invoice_id AS i, movement_type AS t, credit_amount AS c FROM AccountMovement WHERE movement_type = 'COLLECTION'"
      )
      .all()
    expect(am).toEqual([{ i: id, t: 'COLLECTION', c: 5_000 }])
    expect(remaining(id)).toBe(7_000)
  })

  it('kısmi tahsilat zinciri kalanı sıfırlar', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 4_000 })
    service.payInvoice({ invoiceId: id, cashAccountId: BANK, amount: 3_000 })
    const last = service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 5_000 })
    expect(last.remainingAmount).toBe(0)
    expect(last.isFullyPaid).toBe(true)
    expect(remaining(id)).toBe(0)
    expect(party()).toEqual({ borc: 0, alacak: 0 })
    expect(balance(CASH)).toBe(59_000)
    expect(balance(BANK)).toBe(3_000)
    expect(service.listByInvoice({ invoiceId: id }).items).toHaveLength(3)
  })

  it('kalan tutardan fazlasını engeller ve hiçbir şey yazmaz', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 11_000 })
    expect(() => service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 1_001 })).toThrow(
      AppError
    )
    expect(count('Payment')).toBe(1)
    expect(balance(CASH)).toBe(61_000)
    expect(remaining(id)).toBe(1_000)
    // Tam kalan tutar kabul edilir.
    expect(
      service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 1_000 }).isFullyPaid
    ).toBe(true)
  })

  it('kapanmış faturaya yeniden tahsilat girilemez', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 12_000 })
    expect(() => service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 1 })).toThrow(
      AppError
    )
  })
})

describe('alış faturası ödemesi', () => {
  it('PAYMENT yazar, kasadan çıkar, tedarikçi alacağını düşürür', () => {
    const id = invoice('PURCHASE', '2026-02-01', 10_000) // alacak 12.000
    expect(party().alacak).toBe(12_000)
    const r = service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 2_000 })
    expect(r.payment.type).toBe('PAYMENT')
    expect(balance(CASH)).toBe(48_000)
    expect(party()).toEqual({ borc: 0, alacak: 10_000 })
    expect(remaining(id)).toBe(10_000)
    expect(db.prepare('SELECT type FROM CashMovement WHERE amount = 2000').get()).toEqual({
      type: 'OUT'
    })
  })
})

describe('kalan tutar hesabı', () => {
  it('faturaya bağlı ödeme önce düşülür, bağlı olmayan tahsilat kalana dağıtılır', () => {
    const a = invoice('SALES', '2026-02-01', 10_000) // 12.000
    const b = invoice('SALES', '2026-02-05', 5_000) // 6.000
    service.payInvoice({ invoiceId: b, cashAccountId: CASH, amount: 2_000 }) // b kalan 4.000
    cashMovements.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 13_000 })
    // 13.000 serbest tahsilat en eski faturadan başlar: a kapanır (12.000), b'den 1.000 düşer.
    expect(remaining(a)).toBe(0)
    expect(remaining(b)).toBe(3_000)
  })

  it('cari bakiyesi hareket toplamıyla ve kalanlar toplamıyla tutarlıdır', () => {
    const a = invoice('SALES', '2026-02-01', 10_000)
    const b = invoice('SALES', '2026-02-05', 5_000)
    service.payInvoice({ invoiceId: a, cashAccountId: CASH, amount: 3_000 })
    cashMovements.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 4_000 })
    const net = (
      db
        .prepare('SELECT COALESCE(SUM(debit_amount - credit_amount), 0) AS n FROM AccountMovement')
        .get() as { n: number }
    ).n
    expect(net).toBe(party().borc - party().alacak)
    expect((remaining(a) ?? 0) + (remaining(b) ?? 0)).toBe(net)
  })

  it('cari detayındaki açık faturalar aynı kalanı gösterir', () => {
    const a = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: a, cashAccountId: CASH, amount: 3_000 })
    const detail = new AccountMovementService(db, session).getAccountPartyDetailWithSummary({
      accountPartyId: PARTY
    })
    expect(detail.openInvoices).toEqual([
      expect.objectContaining({ id: a, remainingAmount: 9_000, paymentStatus: 'PARTIAL' })
    ])
    expect(detail.summary.netBalance).toBe(9_000)
  })
})

describe('doğrulamalar', () => {
  it('taslak, iptal, olmayan fatura ve olmayan veya pasif hesabı reddeder', () => {
    const draft = invoices.createDraft({
      type: 'SALES',
      accountPartyId: PARTY,
      issueDate: '2026-02-01',
      items: [{ productId: 1, quantity: 1, unitPrice: 1_000, vatRate: 20 }]
    }).id
    const cancelled = invoice('SALES', '2026-02-02', 1_000)
    invoices.cancel({ id: cancelled })
    const ok = invoice('SALES', '2026-02-03', 1_000)
    const pay = (invoiceId: number, cashAccountId = CASH): unknown =>
      service.payInvoice({ invoiceId, cashAccountId, amount: 100 })
    expect(() => pay(draft)).toThrow(AppError)
    expect(() => pay(cancelled)).toThrow(AppError)
    expect(() => pay(999)).toThrow(AppError)
    expect(() => pay(ok, 99)).toThrow(AppError)
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = ?').run(BANK)
    expect(() => pay(ok, BANK)).toThrow(AppError)
    expect(count('Payment')).toBe(0)
    expect(count('CashMovement')).toBe(0)
  })

  it('sıfır, negatif ve kesirli tutarı reddeder', () => {
    const id = invoice('SALES', '2026-02-01', 1_000)
    for (const amount of [0, -1, 1.5]) {
      expect(() => service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount })).toThrow()
    }
  })

  it('oturum yoksa reddeder', () => {
    const id = invoice('SALES', '2026-02-01', 1_000)
    session.end()
    expect(() => service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 1 })).toThrow(
      AppError
    )
    expect(() => service.listByInvoice({ invoiceId: id })).toThrow(AppError)
  })
})

describe('atomik geri alma', () => {
  it('denetim kaydı yazılırken hata olursa hiçbir tablo değişmez', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    const failing = new InvoicePaymentService(
      db,
      session,
      new PaymentRepository(db),
      new CashMovementRepository(db),
      new AccountMovementRepository(db),
      new InvoiceRepository(db),
      {
        recordAction: () => {
          throw new Error('zorlanmış hata')
        }
      } as unknown as AuditRecorder
    )
    const before = {
      cash: balance(CASH),
      party: party(),
      movements: count('AccountMovement')
    }
    expect(() => failing.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 5_000 })).toThrow(
      'zorlanmış hata'
    )
    expect(count('Payment')).toBe(0)
    expect(count('CashMovement')).toBe(0)
    expect(count('AccountMovement')).toBe(before.movements)
    expect(balance(CASH)).toBe(before.cash)
    expect(party()).toEqual(before.party)
    expect(remaining(id)).toBe(12_000)
  })

  it('cari bakiye adımında hata olursa önceki yazmalar da geri alınır', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    const cash = new CashMovementRepository(db)
    cash.settleParty = (): void => {
      throw new Error('cari hatası')
    }
    const failing = new InvoicePaymentService(db, session, undefined, cash)
    expect(() => failing.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 5_000 })).toThrow(
      'cari hatası'
    )
    expect(count('Payment')).toBe(0)
    expect(count('CashMovement')).toBe(0)
    expect(balance(CASH)).toBe(50_000)
  })
})

describe('denetim kaydı ve liste', () => {
  it('INVOICE_PAYMENT_CREATE yazar, tutarı yazmaz', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 4_321 })
    const rows = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'INVOICE_PAYMENT_CREATE'")
      .all() as { details: string }[]
    expect(rows).toHaveLength(1)
    expect(rows[0]?.details).not.toContain('4321')
  })

  it('ödemeleri yeniden eskiye listeler, olmayan faturada hata verir', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 100, date: '2026-02-02' })
    service.payInvoice({ invoiceId: id, cashAccountId: CASH, amount: 200, date: '2026-02-09' })
    expect(service.listByInvoice({ invoiceId: id }).items.map((p) => p.amount)).toEqual([200, 100])
    expect(() => service.listByInvoice({ invoiceId: 999 })).toThrow(AppError)
  })
})

describe('IPC kanalları', () => {
  const create = (): ReturnType<typeof createIpcHandler<'invoice-payment:create'>> =>
    createIpcHandler('invoice-payment:create', (r) => service.payInvoice(r))
  const list = (): ReturnType<typeof createIpcHandler<'invoice-payment:list-by-invoice'>> =>
    createIpcHandler('invoice-payment:list-by-invoice', (r) => service.listByInvoice(r))

  it('invoice-payment:create geçerli istekte sonucu döner', async () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    const result = await create()({ invoiceId: id, cashAccountId: CASH, amount: 12_000 })
    expect(result).toMatchObject({ ok: true, data: { remainingAmount: 0, isFullyPaid: true } })
  })

  it('fazla tutarda BUSINESS_RULE ve alan hatası döner', async () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    const result = await create()({ invoiceId: id, cashAccountId: CASH, amount: 12_001 })
    expect(result).toMatchObject({ ok: false, code: AppErrorCode.BUSINESS_RULE })
    if (!result.ok) expect(result.fieldErrors?.['amount']?.length).toBeGreaterThan(0)
  })

  it('geçersiz, eksik ve fazla alanı reddeder', async () => {
    expect(await create()({ invoiceId: 1, cashAccountId: 1, amount: 0 })).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    expect(await create()({ invoiceId: 1 })).toMatchObject({ ok: false })
    expect(await create()({ invoiceId: 1, cashAccountId: 1, amount: 5, x: 1 })).toMatchObject({
      ok: false
    })
    expect(await list()({ invoiceId: 0 })).toMatchObject({ ok: false })
  })

  it('invoice-payment:list-by-invoice ve oturum yokluğu', async () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    await create()({ invoiceId: id, cashAccountId: CASH, amount: 100 })
    expect(await list()({ invoiceId: id })).toMatchObject({
      ok: true,
      data: { items: [{ amount: 100 }] }
    })
    session.end()
    expect(await list()({ invoiceId: id })).toMatchObject({
      ok: false,
      code: AppErrorCode.UNAUTHORIZED
    })
  })
})
