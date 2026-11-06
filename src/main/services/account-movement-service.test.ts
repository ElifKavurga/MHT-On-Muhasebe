import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { AccountMovementService } from './account-movement-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: AccountMovementService
let invoices: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2
const BOTH = 3

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri A', 'CUSTOMER')
  party.run('Tedarikçi B', 'SUPPLIER')
  party.run('Hem müşteri hem tedarikçi', 'BOTH')
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new AccountMovementService(db, session)
  invoices = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

const invoice = (
  type: 'SALES' | 'PURCHASE',
  accountPartyId: number,
  issueDate: string,
  unitPrice = 10_000
): { id: number; grandTotal: number } =>
  invoices.create({
    type,
    accountPartyId,
    issueDate,
    items: [{ productId: 1, quantity: 1, unitPrice, vatRate: 20 }]
  })

const balances = (id: number): { borc_bakiye: number; alacak_bakiye: number } =>
  db.prepare('SELECT borc_bakiye, alacak_bakiye FROM AccountParty WHERE id = ?').get(id) as {
    borc_bakiye: number
    alacak_bakiye: number
  }
const repo = (): AccountMovementRepository => new AccountMovementRepository(db)

function thrown(fn: () => unknown): AppError {
  try {
    fn()
  } catch (err) {
    if (err instanceof AppError) return err
    throw err
  }
  throw new Error('Hata beklenirdi')
}

/** Cari bakiye alanları ile hareket toplamı her zaman eşit kalmalıdır. */
function expectInSync(id: number): void {
  const b = balances(id)
  expect(repo().netBalance(id)).toBe(b.borc_bakiye - b.alacak_bakiye)
}

describe('fatura hareketleri', () => {
  it('satış faturası cariyi borçlandırır', () => {
    const inv = invoice('SALES', CUSTOMER, '2026-11-06')
    const { items } = service.list({ accountPartyId: CUSTOMER })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      invoiceId: inv.id,
      invoiceNumber: 'SAT-2026-0001',
      movementType: 'INVOICE_SALES',
      debitAmount: 12_000,
      creditAmount: 0,
      runningBalance: 12_000,
      date: '2026-11-06',
      description: 'Fatura SAT-2026-0001'
    })
    expectInSync(CUSTOMER)
  })

  it('alış faturası cariyi alacaklandırır', () => {
    invoice('PURCHASE', SUPPLIER, '2026-11-06')
    expect(service.list({ accountPartyId: SUPPLIER }).items[0]).toMatchObject({
      movementType: 'INVOICE_PURCHASE',
      debitAmount: 0,
      creditAmount: 12_000,
      runningBalance: -12_000
    })
    expectInSync(SUPPLIER)
  })

  it('satış iptali alacak, alış iptali borç yazar; bakiye sıfırlanır', () => {
    const sale = invoice('SALES', CUSTOMER, '2026-11-06')
    invoices.cancel({ id: sale.id })
    const purchase = invoice('PURCHASE', SUPPLIER, '2026-11-06')
    invoices.cancel({ id: purchase.id })

    const c = service.list({ accountPartyId: CUSTOMER }).items
    expect(c[0]).toMatchObject({
      movementType: 'CANCEL',
      debitAmount: 0,
      creditAmount: 12_000,
      runningBalance: 0,
      invoiceNumber: 'SAT-2026-0001'
    })
    const s = service.list({ accountPartyId: SUPPLIER }).items
    expect(s[0]).toMatchObject({
      movementType: 'CANCEL',
      debitAmount: 12_000,
      creditAmount: 0,
      runningBalance: 0
    })
    expectInSync(CUSTOMER)
    expectInSync(SUPPLIER)
  })

  it('taslak iptali hareket yazmaz', () => {
    const r = new InvoiceRepository(db)
    const id = r.createWithDetails(
      {
        invoiceNumber: 'TASLAK-1',
        type: 'SALES',
        accountPartyId: CUSTOMER,
        issueDate: '2026-11-06',
        dueDate: null,
        subtotal: 100,
        vatTotal: 20,
        discountTotal: 0,
        grandTotal: 120,
        status: 'DRAFT',
        description: null,
        items: [
          {
            productId: 1,
            quantity: 1,
            unitPrice: 100,
            vatRate: 20,
            discountAmount: 0,
            vatAmount: 20,
            lineTotal: 120
          }
        ]
      },
      []
    )
    invoices.cancel({ id })
    expect(service.list({ accountPartyId: CUSTOMER }).total).toBe(0)
  })

  it('iskontolu faturada hareket tutarı iskontolu genel toplamdır', () => {
    const inv = invoices.create({
      type: 'SALES',
      accountPartyId: CUSTOMER,
      issueDate: '2026-11-06',
      discountTotal: 2_000,
      items: [{ productId: 1, quantity: 2, unitPrice: 10_000, vatRate: 20 }]
    })
    expect(inv.grandTotal).toBe(21_600)
    expect(service.list({ accountPartyId: CUSTOMER }).items[0]?.debitAmount).toBe(21_600)
    expectInSync(CUSTOMER)
  })

  it('hem müşteri hem tedarikçi olan carinin bakiyesi iki yönde de senkron kalır', () => {
    invoice('SALES', BOTH, '2026-01-01', 10_000)
    const p = invoice('PURCHASE', BOTH, '2026-01-02', 30_000)
    invoice('SALES', BOTH, '2026-01-03', 5_000)
    invoices.cancel({ id: p.id })
    expectInSync(BOTH)
    // 12.000 + 6.000 borç; alış iptaliyle alacak geri alındı
    expect(balances(BOTH)).toEqual({ borc_bakiye: 18_000, alacak_bakiye: 0 })
  })

  it('yürüyen bakiye tarih sırasıyla hesaplanır, liste en yeniden başlar', () => {
    invoice('SALES', CUSTOMER, '2026-03-01', 10_000)
    invoice('SALES', CUSTOMER, '2026-01-01', 20_000)
    const sale3 = invoice('SALES', CUSTOMER, '2026-02-01', 5_000)
    invoices.cancel({ id: sale3.id })
    const { items } = service.list({ accountPartyId: CUSTOMER })
    // en yeni: iptal (bugün), sonra 03-01, 02-01, 01-01
    expect(items.map((i) => i.movementType)).toEqual([
      'CANCEL',
      'INVOICE_SALES',
      'INVOICE_SALES',
      'INVOICE_SALES'
    ])
    const byDate = items.filter((i) => i.movementType === 'INVOICE_SALES')
    expect(byDate.map((i) => [i.date, i.runningBalance])).toEqual([
      ['2026-03-01', 24_000 + 12_000 + 6_000],
      ['2026-02-01', 24_000 + 6_000],
      ['2026-01-01', 24_000]
    ])
    expect(items[0]?.runningBalance).toBe(36_000)
    expectInSync(CUSTOMER)
  })

  it('başka carinin hareketleri karışmaz', () => {
    invoice('SALES', CUSTOMER, '2026-11-06')
    invoice('SALES', BOTH, '2026-11-06', 1_000)
    expect(service.list({ accountPartyId: CUSTOMER }).total).toBe(1)
    expect(service.list({ accountPartyId: BOTH }).items[0]?.runningBalance).toBe(1_200)
  })
})

describe('sayfalama', () => {
  it('yürüyen bakiye sayfalamadan etkilenmez', () => {
    for (let i = 1; i <= 5; i++) invoice('SALES', CUSTOMER, `2026-01-0${String(i)}`, 10_000)
    const p1 = service.list({ accountPartyId: CUSTOMER, page: 1, pageSize: 2 })
    const p3 = service.list({ accountPartyId: CUSTOMER, page: 3, pageSize: 2 })
    expect(p1).toMatchObject({ total: 5, page: 1, pageSize: 2 })
    expect(p1.items.map((i) => i.runningBalance)).toEqual([60_000, 48_000])
    expect(p3.items.map((i) => i.runningBalance)).toEqual([12_000])
  })
})

describe('atomiklik', () => {
  it('hareket yazılamazsa fatura, stok, bakiye ve hareket geri alınır', () => {
    class Failing extends AccountMovementRepository {
      override create(): number {
        throw new Error('zorlanmış hata')
      }
    }
    const failing = new InvoiceService(db, session, undefined, undefined, new Failing(db))
    expect(() =>
      failing.create({
        type: 'SALES',
        accountPartyId: CUSTOMER,
        issueDate: '2026-11-06',
        items: [{ productId: 1, quantity: 5, unitPrice: 100, vatRate: 20 }]
      })
    ).toThrow('zorlanmış hata')
    expect(db.prepare('SELECT COUNT(*) AS n FROM Invoice').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM AccountMovement').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT stock_quantity AS s FROM Product').get()).toEqual({ s: 1000 })
    expect(balances(CUSTOMER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
  })

  it('iptalde hareket yazılamazsa fatura ISSUED kalır, bakiye ve stok değişmez', () => {
    const inv = invoice('SALES', CUSTOMER, '2026-11-06')
    class Failing extends AccountMovementRepository {
      override create(): number {
        throw new Error('zorlanmış hata')
      }
    }
    const failing = new InvoiceService(db, session, undefined, undefined, new Failing(db))
    expect(() => failing.cancel({ id: inv.id })).toThrow('zorlanmış hata')
    expect(invoices.getById({ id: inv.id }).status).toBe('ISSUED')
    expect(balances(CUSTOMER).borc_bakiye).toBe(12_000)
    expect(db.prepare('SELECT stock_quantity AS s FROM Product').get()).toEqual({ s: 999 })
    expect(service.list({ accountPartyId: CUSTOMER }).total).toBe(1)
  })

  it('doğrulama hatası (stok yetersiz) hareket yazmaz', () => {
    expect(() =>
      invoices.create({
        type: 'SALES',
        accountPartyId: CUSTOMER,
        issueDate: '2026-11-06',
        items: [{ productId: 1, quantity: 5_000, unitPrice: 100, vatRate: 20 }]
      })
    ).toThrow()
    expect(db.prepare('SELECT COUNT(*) AS n FROM AccountMovement').get()).toEqual({ n: 0 })
  })
})

describe('hareket silinmez', () => {
  it('hareketler fatura iptalinden sonra da durur', () => {
    const inv = invoice('SALES', CUSTOMER, '2026-11-06')
    invoices.cancel({ id: inv.id })
    expect(service.list({ accountPartyId: CUSTOMER }).total).toBe(2)
  })
})

describe('oturum ve doğrulama', () => {
  it('oturum yoksa UNAUTHORIZED, olmayan cari NOT_FOUND', () => {
    expect(thrown(() => service.list({ accountPartyId: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
    session.end()
    expect(thrown(() => service.list({ accountPartyId: CUSTOMER })).code).toBe(
      AppErrorCode.UNAUTHORIZED
    )
  })

  it('hareketi olmayan cari boş liste döner', () => {
    expect(service.list({ accountPartyId: CUSTOMER })).toMatchObject({ total: 0, items: [] })
  })
})

describe('IPC kanalı', () => {
  const run = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('account-movement:list', (r) => service.list(r))

  it('sözleşmede tanımlıdır', () => {
    expect(ipcContract).toHaveProperty('account-movement:list')
  })

  it('geçerli istek { ok, data } döner', async () => {
    invoice('SALES', CUSTOMER, '2026-11-06')
    expect(await run()({ accountPartyId: CUSTOMER })).toMatchObject({
      ok: true,
      data: { total: 1 }
    })
  })

  it('geçersiz istek VALIDATION_ERROR, olmayan cari NOT_FOUND verir', async () => {
    for (const bad of [
      {},
      { accountPartyId: 0 },
      { accountPartyId: 1, pageSize: 5000 },
      { accountPartyId: 1, x: 1 }
    ]) {
      expect(await run()(bad)).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    }
    expect(await run()({ accountPartyId: 99 })).toMatchObject({ ok: false, code: 'NOT_FOUND' })
  })
})
