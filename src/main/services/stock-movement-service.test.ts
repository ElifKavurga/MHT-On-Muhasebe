import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { StockMovementRepository } from '../repositories/stock-movement-repository'
import { InvoiceService } from './invoice-service'
import { StockMovementService } from './stock-movement-service'

let db: Database.Database
let session: SessionStore
let service: StockMovementService
let invoices: InvoiceService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Tedarikçi', 'SUPPLIER')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Defter', 100)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new StockMovementService(db, session)
  invoices = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

const sale = (productId: number, quantity: number, issueDate: string): { id: number } =>
  invoices.create({
    type: 'SALES',
    accountPartyId: 1,
    issueDate,
    items: [{ productId, quantity, unitPrice: 1_000, vatRate: 20 }]
  })

function thrown(fn: () => unknown): AppError {
  try {
    fn()
  } catch (err) {
    if (err instanceof AppError) return err
    throw err
  }
  throw new Error('Hata beklenirdi')
}

describe('oturum denetimi', () => {
  it('oturum yoksa UNAUTHORIZED verir', () => {
    session.end()
    expect(thrown(() => service.list({})).code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

describe('liste', () => {
  it('fatura hareketleri ürün adı ve fatura numarasıyla gelir; yeni tarih önce', () => {
    sale(1, 2, '2026-01-10')
    const second = sale(1, 3, '2026-02-10')
    const r = service.list({})
    expect(r.total).toBe(2)
    expect(r.items[0]).toMatchObject({
      productName: 'Kalem',
      invoiceId: second.id,
      invoiceNumber: 'SAT-2026-0002',
      type: 'OUT',
      quantity: 3,
      unitPrice: 1_000,
      date: '2026-02-10'
    })
    expect(r.items[1]?.date).toBe('2026-01-10')
  })

  it('iptal ters hareketi de listelenir', () => {
    const inv = sale(1, 2, '2026-01-10')
    invoices.cancel({ id: inv.id })
    const r = service.list({ productId: 1 })
    expect(r.items.map((i) => i.type).sort()).toEqual(['IN', 'OUT'])
    expect(r.items.every((i) => i.invoiceNumber === 'SAT-2026-0001')).toBe(true)
  })

  it('fatura dışı hareket fatura numarasız gelir', () => {
    db.prepare(
      "INSERT INTO StockMovement (product_id, type, quantity, unit_price, date) VALUES (1, 'IN', 5, 100, '2026-03-01')"
    ).run()
    expect(service.list({}).items[0]).toMatchObject({ invoiceId: null, invoiceNumber: null })
  })

  it('ürün, tür ve tarih aralığı süzgeçleri', () => {
    sale(1, 2, '2026-01-10')
    sale(2, 1, '2026-02-10')
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: 2,
      issueDate: '2026-03-10',
      items: [{ productId: 1, quantity: 7, unitPrice: 500, vatRate: 20 }]
    })
    expect(service.list({ productId: 1 }).total).toBe(2)
    expect(service.list({ productId: 2 }).total).toBe(1)
    expect(service.list({ type: 'IN' }).total).toBe(1)
    expect(service.list({ type: 'OUT' }).total).toBe(2)
    expect(service.list({ dateFrom: '2026-02-01', dateTo: '2026-02-28' }).total).toBe(1)
    expect(service.list({ productId: 99 })).toMatchObject({ total: 0, items: [] })
  })

  it('sayfalama', () => {
    for (let i = 1; i <= 5; i++) sale(1, 1, `2026-01-0${String(i)}`)
    const p2 = service.list({ page: 2, pageSize: 2 })
    expect(p2).toMatchObject({ total: 5, page: 2, pageSize: 2 })
    expect(p2.items.map((i) => i.date)).toEqual(['2026-01-03', '2026-01-02'])
    expect(service.list({ page: 3, pageSize: 2 }).items).toHaveLength(1)
  })
})

describe('repository', () => {
  it('listByProduct ve listAll', () => {
    sale(1, 1, '2026-01-01')
    sale(2, 1, '2026-01-02')
    const repo = new StockMovementRepository(db)
    const base = { page: 1, pageSize: 10 }
    expect(repo.listAll(base).total).toBe(2)
    expect(repo.listByProduct(2, base).items.map((i) => i.productName)).toEqual(['Defter'])
  })
})

describe('IPC kanalı', () => {
  const run = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('stock-movement:list', (r) => service.list(r))

  it('sözleşmede tanımlıdır', () => {
    expect(ipcContract).toHaveProperty('stock-movement:list')
  })

  it('geçerli istek { ok, data } döner', async () => {
    sale(1, 1, '2026-01-01')
    expect(await run()({ productId: 1 })).toMatchObject({ ok: true, data: { total: 1 } })
  })

  it('geçersiz istek VALIDATION_ERROR verir', async () => {
    const bad = [
      { productId: 0 },
      { type: 'MOVE' },
      { dateFrom: '2026-02-01', dateTo: '2026-01-01' },
      { pageSize: 5000 },
      { foo: 1 }
    ]
    for (const request of bad) {
      expect(await run()(request)).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    }
  })
})

describe('fatura listesi cari süzgeci (ekstre)', () => {
  it('yalnızca seçili carinin faturaları gelir', () => {
    sale(1, 1, '2026-01-01')
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: 2,
      issueDate: '2026-01-02',
      items: [{ productId: 1, quantity: 1, unitPrice: 100, vatRate: 20 }]
    })
    expect(invoices.list({ accountPartyId: 1 }).items.map((i) => i.accountPartyName)).toEqual([
      'Müşteri'
    ])
    expect(invoices.list({ accountPartyId: 2 }).total).toBe(1)
    expect(invoices.list({ accountPartyId: 99 }).total).toBe(0)
  })
})
