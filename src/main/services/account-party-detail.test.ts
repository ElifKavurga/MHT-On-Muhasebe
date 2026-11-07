import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementService } from './account-movement-service'
import { CashMovementService } from './cash-movement-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: AccountMovementService
let invoices: InvoiceService
let cash: CashMovementService

const BOTH = 1
const EMPTY = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Karşı Taraf', 'BOTH')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Hareketsiz', 'CUSTOMER')").run()
  db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Ana kasa', 'CASH', 0)").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new AccountMovementService(db, session)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

const invoice = (type: 'SALES' | 'PURCHASE', date: string, unitPrice: number): number =>
  invoices.create({
    type,
    accountPartyId: BOTH,
    issueDate: date,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20 }]
  }).id

const detail = (id = BOTH): ReturnType<typeof service.getAccountPartyDetailWithSummary> =>
  service.getAccountPartyDetailWithSummary({ accountPartyId: id })

describe('cari detayı', () => {
  it('hareketsiz carinin tüm toplamları sıfırdır', () => {
    const d = detail(EMPTY)
    expect(d.party.name).toBe('Hareketsiz')
    expect(d.summary).toEqual({ totalDebit: 0, totalCredit: 0, netBalance: 0 })
    expect(d.recentMovements).toEqual([])
    expect(d.openInvoices).toEqual([])
  })

  it('toplam borç, alacak ve net bakiyeyi hareketlerden hesaplar', () => {
    invoice('SALES', '2026-02-01', 10_000) // borç 12.000
    invoice('PURCHASE', '2026-02-02', 5_000) // alacak 6.000
    cash.createCollection({
      accountPartyId: BOTH,
      cashAccountId: 1,
      amount: 2_000,
      date: '2026-02-03'
    })
    const d = detail()
    // Tahsilat alacak, ödeme borç tarafına yazılır.
    expect(d.summary).toEqual({ totalDebit: 12_000, totalCredit: 8_000, netBalance: 4_000 })
  })

  it('net bakiye kart bakiyeleriyle ve son hareketin yürüyen bakiyesiyle tutarlıdır', () => {
    invoice('SALES', '2026-02-01', 10_000)
    invoice('PURCHASE', '2026-02-02', 5_000)
    cash.createCollection({
      accountPartyId: BOTH,
      cashAccountId: 1,
      amount: 2_000,
      date: '2026-02-03'
    })
    cash.createPayment({ accountPartyId: BOTH, cashAccountId: 1, amount: 500, date: '2026-02-04' })
    const d = detail()
    expect(d.summary.netBalance).toBe(d.party.borcBakiye - d.party.alacakBakiye)
    expect(d.recentMovements[0]?.runningBalance).toBe(d.summary.netBalance)
    expect(d.summary.totalDebit - d.summary.totalCredit).toBe(d.summary.netBalance)
  })

  it('son hareketler yeniden eskiye sıralıdır ve fatura, tahsilat, ödemeyi içerir', () => {
    invoice('SALES', '2026-02-01', 10_000)
    cash.createCollection({
      accountPartyId: BOTH,
      cashAccountId: 1,
      amount: 2_000,
      date: '2026-02-03'
    })
    cash.createPayment({ accountPartyId: BOTH, cashAccountId: 1, amount: 500, date: '2026-02-04' })
    expect(detail().recentMovements.map((m) => m.movementType)).toEqual([
      'PAYMENT',
      'COLLECTION',
      'INVOICE_SALES'
    ])
  })

  it('son hareketler sınırlıdır ama toplamlar tüm geçmişi kapsar', () => {
    for (let i = 1; i <= 25; i++) invoice('SALES', `2026-03-${String(i).padStart(2, '0')}`, 1_000)
    const d = detail()
    expect(d.recentMovements).toHaveLength(20)
    expect(d.summary.totalDebit).toBe(25 * 1_200)
    expect(d.recentMovements[0]?.runningBalance).toBe(25 * 1_200)
  })

  it('iptal edilen fatura toplamları ters kayıtla dengeler', () => {
    const id = invoice('SALES', '2026-02-01', 10_000)
    invoices.cancel({ id })
    const d = detail()
    expect(d.summary.netBalance).toBe(0)
    expect(d.summary.totalDebit).toBe(12_000)
    expect(d.summary.totalCredit).toBe(12_000)
    expect(d.openInvoices).toEqual([])
  })
})

describe('açık faturalar', () => {
  it('ödenmemiş fatura UNPAID, kısmi ödenmiş PARTIAL olarak gelir', () => {
    const first = invoice('SALES', '2026-02-01', 10_000) // 12.000
    const second = invoice('SALES', '2026-02-05', 5_000) // 6.000
    cash.createCollection({
      accountPartyId: BOTH,
      cashAccountId: 1,
      amount: 13_000,
      date: '2026-02-06'
    })
    const open = detail().openInvoices
    // 13.000 tahsilat en eski faturayı kapatır, ikinciden 1.000 düşer.
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({
      id: second,
      remainingAmount: 5_000,
      grandTotal: 6_000,
      paymentStatus: 'PARTIAL'
    })
    expect(open.some((o) => o.id === first)).toBe(false)
  })

  it('tahsilatsız faturalar eskiden yeniye UNPAID listelenir', () => {
    const a = invoice('SALES', '2026-02-01', 10_000)
    const b = invoice('SALES', '2026-02-05', 5_000)
    const open = detail().openInvoices
    expect(open.map((o) => [o.id, o.paymentStatus])).toEqual([
      [a, 'UNPAID'],
      [b, 'UNPAID']
    ])
  })

  it('tam ödenen fatura listede yoktur', () => {
    invoice('SALES', '2026-02-01', 10_000)
    cash.createCollection({ accountPartyId: BOTH, cashAccountId: 1, amount: 12_000 })
    expect(detail().openInvoices).toEqual([])
  })

  it('tahsilat satış, ödeme alış faturalarına ayrı ayrı dağıtılır', () => {
    const sale = invoice('SALES', '2026-02-01', 10_000)
    const purchase = invoice('PURCHASE', '2026-02-02', 5_000)
    cash.createPayment({ accountPartyId: BOTH, cashAccountId: 1, amount: 1_000 })
    const open = detail().openInvoices
    expect(open.find((o) => o.id === sale)).toMatchObject({
      remainingAmount: 12_000,
      paymentStatus: 'UNPAID'
    })
    expect(open.find((o) => o.id === purchase)).toMatchObject({
      type: 'PURCHASE',
      remainingAmount: 5_000,
      paymentStatus: 'PARTIAL'
    })
  })

  it('taslak faturalar açık fatura sayılmaz', () => {
    invoices.createDraft({
      type: 'SALES',
      accountPartyId: BOTH,
      issueDate: '2026-02-01',
      items: [{ productId: 1, quantity: 1, unitPrice: 1_000, vatRate: 20 }]
    })
    expect(detail().openInvoices).toEqual([])
  })

  it('kalan tutarlar fatura servisindeki kalan tutarla aynıdır', () => {
    invoice('SALES', '2026-02-01', 10_000)
    const b = invoice('SALES', '2026-02-05', 5_000)
    cash.createCollection({ accountPartyId: BOTH, cashAccountId: 1, amount: 13_000 })
    const fromInvoice = invoices.getById({ id: b }).remainingAmount
    expect(detail().openInvoices[0]?.remainingAmount).toBe(fromInvoice)
  })
})

describe('erişim ve IPC', () => {
  it('olmayan cari bulunamadı hatası verir', () => {
    expect(() => detail(99)).toThrow(AppError)
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() => detail()).toThrow(AppError)
  })

  const run = (): ReturnType<typeof createIpcHandler<'account-party:get-detail'>> =>
    createIpcHandler('account-party:get-detail', (r) => service.getAccountPartyDetailWithSummary(r))

  it('account-party:get-detail geçerli istekte detayı döner', async () => {
    invoice('SALES', '2026-02-01', 10_000)
    const result = await run()({ accountPartyId: BOTH })
    expect(result).toMatchObject({
      ok: true,
      data: { summary: { netBalance: 12_000 }, party: { id: BOTH } }
    })
  })

  it('geçersiz, eksik ve fazla alanı reddeder', async () => {
    expect(await run()({ accountPartyId: 0 })).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    expect(await run()({})).toMatchObject({ ok: false })
    expect(await run()({ accountPartyId: 1, x: 1 })).toMatchObject({ ok: false })
  })

  it('olmayan cari NOT_FOUND döner', async () => {
    expect(await run()({ accountPartyId: 99 })).toMatchObject({
      ok: false,
      code: AppErrorCode.NOT_FOUND
    })
  })
})
