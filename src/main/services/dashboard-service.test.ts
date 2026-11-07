import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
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
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new DashboardService(db, session)
  invoices = new InvoiceService(db, session)
  cash = new CashMovementService(db, session)
})
afterEach(() => {
  db.close()
})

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
      totalReceivable: 0,
      totalPayable: 0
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
    db.prepare("UPDATE CashAccount SET balance = 25000 WHERE name = 'Ana kasa'").run()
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
    db.prepare(
      'UPDATE AccountParty SET borc_bakiye = 9000, alacak_bakiye = 4000 WHERE id = 1'
    ).run()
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
