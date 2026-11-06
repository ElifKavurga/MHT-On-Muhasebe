import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { computeTotals, InvoiceService, vatOf } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2
const BOTH = 3
const P1 = 1
const P2 = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type, is_active) VALUES (?, ?, ?)')
  party.run('Müşteri A', 'CUSTOMER', 1)
  party.run('Tedarikçi B', 'SUPPLIER', 1)
  party.run('Hem müşteri hem tedarikçi', 'BOTH', 1)
  party.run('Pasif cari', 'CUSTOMER', 0)
  const product = db.prepare(
    'INSERT INTO Product (name, stock_quantity, is_active) VALUES (?, ?, ?)'
  )
  product.run('Kalem', 100, 1)
  product.run('Defter', 50, 1)
  product.run('Pasif ürün', 10, 0)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

type CreateRequest = Parameters<InvoiceService['create']>[0]
const request = (patch: Record<string, unknown> = {}): CreateRequest => ({
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-11-06',
  items: [{ productId: P1, quantity: 2, unitPrice: 10_000, vatRate: 20 }],
  ...patch
})

const stock = (id: number): number =>
  (db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = ?').get(id) as { s: number }).s
const balances = (id: number): { borc_bakiye: number; alacak_bakiye: number } =>
  db.prepare('SELECT borc_bakiye, alacak_bakiye FROM AccountParty WHERE id = ?').get(id) as {
    borc_bakiye: number
    alacak_bakiye: number
  }
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
const auditActions = (): string[] =>
  (db.prepare('SELECT action FROM AuditLog ORDER BY id').all() as { action: string }[]).map(
    (r) => r.action
  )

function thrown(fn: () => unknown): AppError {
  try {
    fn()
  } catch (err) {
    if (err instanceof AppError) return err
    throw err
  }
  throw new Error('Hata beklenirdi')
}

describe('tutar hesabı', () => {
  it('KDV kalem bazında kuruşa yuvarlanır, genel toplam kalemlerin toplamıdır', () => {
    // 3 x 3,33 TL = 999 kuruş; %1 KDV = 9,99 -> 10; %10 KDV = 99,9 -> 100
    const t = computeTotals([
      { productId: 1, quantity: 3, unitPrice: 333, discountAmount: 0, vatRate: 1 },
      { productId: 2, quantity: 3, unitPrice: 333, discountAmount: 0, vatRate: 10 }
    ])
    expect(t.items.map((i) => i.vatAmount)).toEqual([10, 100])
    expect(t.items.map((i) => i.lineTotal)).toEqual([1009, 1099])
    expect(t).toMatchObject({ subtotal: 1998, vatTotal: 110, grandTotal: 2108 })
  })

  it('yarım kuruş yukarı yuvarlanır; sıfır tutar ve sıfır oran', () => {
    expect(vatOf(25, 20)).toBe(5)
    expect(vatOf(2, 20)).toBe(0) // 0,4 -> 0
    expect(vatOf(3, 20)).toBe(1) // 0,6 -> 1
    expect(vatOf(5, 10)).toBe(1) // 0,5 -> 1
    expect(vatOf(0, 20)).toBe(0)
    expect(vatOf(12_345, 0)).toBe(0)
  })

  it('aşırı büyük kalem tutarı VALIDATION_ERROR verir', () => {
    const err = thrown(() =>
      computeTotals([
        {
          productId: 1,
          quantity: 1_000_000,
          unitPrice: Number.MAX_SAFE_INTEGER,
          discountAmount: 0,
          vatRate: 20
        }
      ])
    )
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
  })
})

describe('oturum denetimi', () => {
  it('oturum yoksa her işlem UNAUTHORIZED verir', () => {
    session.end()
    const calls = [
      () => service.list({}),
      () => service.getById({ id: 1 }),
      () => service.create(request()),
      () => service.cancel({ id: 1 })
    ]
    for (const call of calls) expect(thrown(call).code).toBe(AppErrorCode.UNAUTHORIZED)
    expect(count('Invoice')).toBe(0)
  })
})

describe('satış faturası', () => {
  it('fatura, kalem, stok çıkışı, stok miktarı ve cari borç tek seferde yazılır', () => {
    const inv = service.create(
      request({
        items: [
          { productId: P1, quantity: 2, unitPrice: 10_000, vatRate: 20 },
          { productId: P2, quantity: 1, unitPrice: 5_050, vatRate: 10 }
        ]
      })
    )
    // 20.000 + %20 = 4.000 ; 5.050 + %10 = 505 (yarım yukarı) -> 505
    expect(inv).toMatchObject({
      invoiceNumber: 'SAT-2026-0001',
      type: 'SALES',
      status: 'ISSUED',
      subtotal: 25_050,
      vatTotal: 4_505,
      grandTotal: 29_555,
      accountPartyName: 'Müşteri A'
    })
    expect(inv.items).toHaveLength(2)
    expect(inv.items[0]).toMatchObject({
      productName: 'Kalem',
      vatAmount: 4_000,
      lineTotal: 24_000
    })
    expect(stock(P1)).toBe(98)
    expect(stock(P2)).toBe(49)
    expect(balances(CUSTOMER)).toEqual({ borc_bakiye: 29_555, alacak_bakiye: 0 })
    const moves = db.prepare('SELECT * FROM StockMovement ORDER BY id').all()
    expect(moves).toHaveLength(2)
    expect(moves[0]).toMatchObject({
      type: 'OUT',
      quantity: 2,
      invoice_id: inv.id,
      date: '2026-11-06'
    })
  })

  it('sıfır birim fiyatlı kalem sıfır tutar üretir ama stok düşer', () => {
    const inv = service.create(
      request({ items: [{ productId: P1, quantity: 1, unitPrice: 0, vatRate: 20 }] })
    )
    expect(inv.grandTotal).toBe(0)
    expect(stock(P1)).toBe(99)
  })

  it('istemciden gelen toplamlar reddedilir (IPC doğrulaması)', async () => {
    const run = createIpcHandler('invoice:create', (r) => service.create(r))
    const result = await run({ ...request(), grandTotal: 1 })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(count('Invoice')).toBe(0)
  })
})

describe('alış faturası', () => {
  it('cari alacak bakiyesi ve stok artar, IN hareketi yazılır', () => {
    const inv = service.create(
      request({
        type: 'PURCHASE',
        accountPartyId: SUPPLIER,
        items: [{ productId: P1, quantity: 10, unitPrice: 1_000, vatRate: 20 }]
      })
    )
    expect(inv).toMatchObject({ invoiceNumber: 'ALS-2026-0001', grandTotal: 12_000 })
    expect(stock(P1)).toBe(110)
    expect(balances(SUPPLIER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 12_000 })
    expect(db.prepare('SELECT type FROM StockMovement').get()).toEqual({ type: 'IN' })
  })
})

describe('numara üretimi', () => {
  it('tür ve yıla göre ayrı, boşluksuz sayaç', () => {
    expect(service.create(request()).invoiceNumber).toBe('SAT-2026-0001')
    expect(service.create(request()).invoiceNumber).toBe('SAT-2026-0002')
    expect(service.create(request({ issueDate: '2027-01-02' })).invoiceNumber).toBe('SAT-2027-0001')
    expect(
      service.create(request({ type: 'PURCHASE', accountPartyId: SUPPLIER })).invoiceNumber
    ).toBe('ALS-2026-0001')
  })

  it('iptal edilen faturanın numarası yeniden kullanılmaz', () => {
    const first = service.create(request())
    service.cancel({ id: first.id })
    expect(service.create(request()).invoiceNumber).toBe('SAT-2026-0002')
  })

  it('elle girilen numara büyük harfe çevrilir; çakışma ALREADY_EXISTS verir', () => {
    expect(service.create(request({ invoiceNumber: 'abc-1' })).invoiceNumber).toBe('ABC-1')
    const err = thrown(() => service.create(request({ invoiceNumber: 'ABC-1' })))
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toHaveProperty('invoiceNumber')
    expect(count('Invoice')).toBe(1)
  })

  it('elle girilen numara otomatik sayacı bozmaz', () => {
    service.create(request({ invoiceNumber: 'SAT-2026-0007' }))
    expect(service.create(request()).invoiceNumber).toBe('SAT-2026-0008')
  })
})

describe('doğrulamalar', () => {
  it('olmayan ve pasif cari reddedilir', () => {
    expect(thrown(() => service.create(request({ accountPartyId: 99 }))).code).toBe(
      AppErrorCode.VALIDATION_ERROR
    )
    expect(thrown(() => service.create(request({ accountPartyId: 4 }))).code).toBe(
      AppErrorCode.BUSINESS_RULE
    )
  })

  it('cari türü fatura türüne uymalı; BOTH ikisine de uyar', () => {
    expect(thrown(() => service.create(request({ accountPartyId: SUPPLIER }))).code).toBe(
      AppErrorCode.BUSINESS_RULE
    )
    expect(
      thrown(() => service.create(request({ type: 'PURCHASE', accountPartyId: CUSTOMER }))).code
    ).toBe(AppErrorCode.BUSINESS_RULE)
    service.create(request({ accountPartyId: BOTH }))
    service.create(request({ type: 'PURCHASE', accountPartyId: BOTH }))
  })

  it('olmayan veya pasif ürün reddedilir, hiçbir şey yazılmaz', () => {
    const missing = thrown(() =>
      service.create(
        request({ items: [{ productId: 99, quantity: 1, unitPrice: 1, vatRate: 20 }] })
      )
    )
    expect(missing.fieldErrors).toHaveProperty(['items.0.productId'])
    const inactive = thrown(() =>
      service.create(request({ items: [{ productId: 3, quantity: 1, unitPrice: 1, vatRate: 20 }] }))
    )
    expect(inactive.code).toBe(AppErrorCode.BUSINESS_RULE)
    expect(count('Invoice')).toBe(0)
    expect(count('StockMovement')).toBe(0)
  })
})

describe('atomiklik', () => {
  it('ortada hata olursa fatura, kalem, hareket, stok, bakiye ve denetim kaydı geri alınır', () => {
    class Failing extends InvoiceRepository {
      override adjustPartyBalance(): void {
        throw new Error('zorlanmış hata')
      }
    }
    const failing = new InvoiceService(db, session, new Failing(db))
    expect(() => failing.create(request())).toThrow('zorlanmış hata')
    expect(count('Invoice')).toBe(0)
    expect(count('InvoiceItem')).toBe(0)
    expect(count('StockMovement')).toBe(0)
    expect(stock(P1)).toBe(100)
    expect(balances(CUSTOMER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
    expect(auditActions()).toEqual([])
  })

  it('iptal sırasında hata olursa fatura ISSUED kalır, stok ve bakiye değişmez', () => {
    const inv = service.create(request())
    class Failing extends InvoiceRepository {
      override updateStatus(): boolean {
        throw new Error('zorlanmış hata')
      }
    }
    const failing = new InvoiceService(db, session, new Failing(db))
    expect(() => failing.cancel({ id: inv.id })).toThrow('zorlanmış hata')
    expect(service.getById({ id: inv.id }).status).toBe('ISSUED')
    expect(stock(P1)).toBe(98)
    expect(balances(CUSTOMER).borc_bakiye).toBe(inv.grandTotal)
    expect(count('StockMovement')).toBe(1)
    expect(auditActions()).toEqual([AUDIT_ACTIONS.INVOICE_CREATE])
  })
})

describe('iptal', () => {
  it('satış iptali stok ve cari borcu geri alır, ters hareket ekler', () => {
    const inv = service.create(request())
    const cancelled = service.cancel({ id: inv.id })
    expect(cancelled.status).toBe('CANCELLED')
    expect(cancelled.invoiceNumber).toBe(inv.invoiceNumber)
    expect(stock(P1)).toBe(100)
    expect(balances(CUSTOMER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
    const moves = db.prepare('SELECT type, quantity FROM StockMovement ORDER BY id').all()
    expect(moves).toEqual([
      { type: 'OUT', quantity: 2 },
      { type: 'IN', quantity: 2 }
    ])
    expect(count('Invoice')).toBe(1)
  })

  it('alış iptali stok ve cari alacağı geri alır', () => {
    const inv = service.create(request({ type: 'PURCHASE', accountPartyId: SUPPLIER }))
    service.cancel({ id: inv.id })
    expect(stock(P1)).toBe(100)
    expect(balances(SUPPLIER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
    expect(db.prepare('SELECT type FROM StockMovement ORDER BY id DESC').get()).toEqual({
      type: 'OUT'
    })
  })

  it('iptal yalnızca ilgili faturanın etkisini geri alır', () => {
    const a = service.create(request())
    service.create(request())
    service.cancel({ id: a.id })
    expect(stock(P1)).toBe(98)
    expect(balances(CUSTOMER).borc_bakiye).toBe(a.grandTotal)
  })

  it('ikinci iptal BUSINESS_RULE verir, bakiye iki kez düşmez', () => {
    const inv = service.create(request())
    service.cancel({ id: inv.id })
    expect(thrown(() => service.cancel({ id: inv.id })).code).toBe(AppErrorCode.BUSINESS_RULE)
    expect(stock(P1)).toBe(100)
    expect(balances(CUSTOMER).borc_bakiye).toBe(0)
  })

  it('olmayan fatura NOT_FOUND verir', () => {
    expect(thrown(() => service.cancel({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
    expect(thrown(() => service.getById({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })

  it('taslak iptali stok ve bakiyeyi değiştirmez', () => {
    const repo = new InvoiceRepository(db)
    const id = repo.createWithDetails(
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
            productId: P1,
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
    expect(service.cancel({ id }).status).toBe('CANCELLED')
    expect(stock(P1)).toBe(100)
    expect(balances(CUSTOMER).borc_bakiye).toBe(0)
    expect(count('StockMovement')).toBe(0)
  })
})

describe('denetim kaydı', () => {
  it('oluşturma ve iptal yazılır; tutar ve cari adı ayrıntıya girmez', () => {
    const inv = service.create(request())
    service.cancel({ id: inv.id })
    expect(auditActions()).toEqual([AUDIT_ACTIONS.INVOICE_CREATE, AUDIT_ACTIONS.INVOICE_CANCEL])
    const row = db.prepare('SELECT * FROM AuditLog ORDER BY id').get() as Record<string, unknown>
    expect(row).toMatchObject({
      user_id: 1,
      entity_type: 'Invoice',
      entity_id: String(inv.id),
      details: 'SAT-2026-0001 (satış)'
    })
  })

  it('başarısız işlem ve ikinci iptal kayıt yazmaz', () => {
    expect(() => service.create(request({ accountPartyId: 99 }))).toThrow()
    const inv = service.create(request())
    service.cancel({ id: inv.id })
    expect(() => service.cancel({ id: inv.id })).toThrow()
    expect(auditActions()).toEqual([AUDIT_ACTIONS.INVOICE_CREATE, AUDIT_ACTIONS.INVOICE_CANCEL])
  })
})

describe('liste', () => {
  beforeEach(() => {
    service.create(request({ issueDate: '2026-01-10' }))
    service.create(request({ issueDate: '2026-02-10', accountPartyId: BOTH }))
    const p = service.create(
      request({ type: 'PURCHASE', accountPartyId: SUPPLIER, issueDate: '2026-03-10' })
    )
    service.cancel({ id: p.id })
  })

  it('en yeni fatura tarihi önce gelir ve toplam sayılır', () => {
    const r = service.list({})
    expect(r.total).toBe(3)
    expect(r.items.map((i) => i.issueDate)).toEqual(['2026-03-10', '2026-02-10', '2026-01-10'])
    expect(r).toMatchObject({ page: 1, pageSize: 50 })
  })

  it('tür, durum, tarih aralığı ve arama filtreleri', () => {
    expect(service.list({ type: 'PURCHASE' }).total).toBe(1)
    expect(service.list({ status: 'CANCELLED' }).total).toBe(1)
    expect(service.list({ status: 'ISSUED' }).total).toBe(2)
    expect(service.list({ dateFrom: '2026-02-01', dateTo: '2026-02-10' }).total).toBe(1)
    expect(service.list({ search: 'tedarikçi' }).items[0]?.accountPartyName).toBe('Tedarikçi B')
    expect(service.list({ search: 'ALS-2026' }).total).toBe(1)
    expect(service.list({ search: '%' }).total).toBe(0)
    expect(service.list({ search: 'yok' }).total).toBe(0)
  })

  it('sayfalama', () => {
    const r = service.list({ page: 2, pageSize: 2 })
    expect(r.total).toBe(3)
    expect(r.items).toHaveLength(1)
  })
})

describe('IPC kanalları', () => {
  it('dört kanal sözleşmede tanımlıdır', () => {
    for (const ch of ['list', 'get-by-id', 'create', 'cancel']) {
      expect(ipcContract).toHaveProperty(`invoice:${ch}`)
    }
  })

  it('geçersiz istek VALIDATION_ERROR ve Türkçe alan hatası döner', async () => {
    const run = createIpcHandler('invoice:create', (r) => service.create(r))
    const result = await run(request({ accountPartyId: 0, items: [] }))
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { accountPartyId: ['Cari seçin'], items: ['En az bir kalem ekleyin'] }
    })
  })

  it('oluştur, getir, listele, iptal et akışı { ok, data } döner', async () => {
    const create = createIpcHandler('invoice:create', (r) => service.create(r))
    const get = createIpcHandler('invoice:get-by-id', (r) => service.getById(r))
    const list = createIpcHandler('invoice:list', (r) => service.list(r))
    const cancel = createIpcHandler('invoice:cancel', (r) => service.cancel(r))
    const created = (await create(request())) as { ok: true; data: { id: number } }
    expect(created.ok).toBe(true)
    expect(await get({ id: created.data.id })).toMatchObject({ ok: true })
    expect(await list({})).toMatchObject({ ok: true, data: { total: 1 } })
    expect(await cancel({ id: created.data.id })).toMatchObject({
      ok: true,
      data: { status: 'CANCELLED' }
    })
    expect(await cancel({ id: created.data.id })).toMatchObject({
      ok: false,
      code: 'BUSINESS_RULE'
    })
    expect(await get({ id: 0 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })
})

describe('iskonto', () => {
  const lines = (patch: Record<string, unknown>[] = [{}]): Record<string, unknown>[] =>
    patch.map((p) => ({ productId: P1, quantity: 2, unitPrice: 10_000, vatRate: 20, ...p }))

  it('kalem iskontosu matrahı ve KDV yi düşürür; kayıtlı alanlar tutarlıdır', () => {
    const inv = service.create(request({ items: lines([{ discountAmount: 5_000 }]) }))
    expect(inv).toMatchObject({
      subtotal: 15_000,
      vatTotal: 3_000,
      discountTotal: 0,
      grandTotal: 18_000
    })
    expect(inv.items[0]).toMatchObject({
      discountAmount: 5_000,
      vatAmount: 3_000,
      lineTotal: 18_000
    })
    expect(balances(CUSTOMER).borc_bakiye).toBe(18_000)
  })

  it('genel iskonto kalemlere paylaştırılır; toplamlar ve cari bakiye iskontolu tutardır', () => {
    const inv = service.create(
      request({
        discountTotal: 3_000,
        items: [
          { productId: P1, quantity: 1, unitPrice: 10_000, vatRate: 20 },
          { productId: P2, quantity: 1, unitPrice: 5_000, vatRate: 10 }
        ]
      })
    )
    expect(inv).toMatchObject({
      subtotal: 12_000,
      vatTotal: 2_000,
      discountTotal: 3_000,
      grandTotal: 14_000
    })
    expect(inv.items.map((i) => i.vatAmount)).toEqual([1_600, 400])
    expect(inv.items.reduce((sum, i) => sum + i.lineTotal, 0)).toBe(inv.grandTotal)
    expect(balances(CUSTOMER).borc_bakiye).toBe(14_000)
    // Stok miktarı iskontodan etkilenmez.
    expect(stock(P1)).toBe(99)
  })

  it('iskontolu faturanın iptali cari bakiyeyi iskontolu tutar kadar geri alır', () => {
    const inv = service.create(
      request({ discountTotal: 1_000, items: lines([{ discountAmount: 2_000 }]) })
    )
    service.cancel({ id: inv.id })
    expect(balances(CUSTOMER).borc_bakiye).toBe(0)
    expect(stock(P1)).toBe(100)
  })

  it('kalem iskontosu kalem tutarını aşarsa VALIDATION_ERROR ve hiçbir şey yazılmaz', () => {
    const err = thrown(() =>
      service.create(request({ items: lines([{ discountAmount: 20_001 }]) }))
    )
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors).toHaveProperty(['items.0.discountAmount'])
    expect(count('Invoice')).toBe(0)
    expect(stock(P1)).toBe(100)
  })

  it('genel iskonto kalemlerin toplamını aşarsa VALIDATION_ERROR verir', () => {
    const err = thrown(() => service.create(request({ discountTotal: 20_001 })))
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors).toHaveProperty('discountTotal')
    expect(count('Invoice')).toBe(0)
  })

  it('tam genel iskonto faturayı sıfırlar', () => {
    const inv = service.create(request({ discountTotal: 20_000 }))
    expect(inv).toMatchObject({ subtotal: 0, vatTotal: 0, grandTotal: 0, discountTotal: 20_000 })
  })

  it('negatif veya kesirli iskonto IPC doğrulamasında reddedilir', async () => {
    const run = createIpcHandler('invoice:create', (r) => service.create(r))
    for (const patch of [
      { discountTotal: -1 },
      { discountTotal: 1.5 },
      { items: lines([{ discountAmount: -5 }]) }
    ]) {
      expect(await run(request(patch))).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    }
    expect(count('Invoice')).toBe(0)
  })

  it('iskonto verilmezse 0 sayılır', () => {
    const inv = service.create(request())
    expect(inv.discountTotal).toBe(0)
    expect(inv.items[0]?.discountAmount).toBe(0)
  })
})

describe('stok yetersizliği (satış)', () => {
  const sellLines = (rows: [number, number][]): Record<string, unknown>[] =>
    rows.map(([productId, quantity]) => ({ productId, quantity, unitPrice: 1_000, vatRate: 20 }))
  const nothingWritten = (): void => {
    expect(count('Invoice')).toBe(0)
    expect(count('InvoiceItem')).toBe(0)
    expect(count('StockMovement')).toBe(0)
    expect(balances(CUSTOMER)).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
    expect(auditActions()).toEqual([])
  }

  it('istenen miktar stoku aşarsa kalem altına alan hatası verir, hiçbir şey yazılmaz', () => {
    const err = thrown(() => service.create(request({ items: sellLines([[P1, 101]]) })))
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors).toEqual({
      'items.0.quantity': ['Stok yetersiz. Mevcut stok: 100 ADET, istenen: 101 ADET.']
    })
    expect(stock(P1)).toBe(100)
    nothingWritten()
  })

  it('istenen miktar stoka eşitse geçer ve stok sıfıra iner', () => {
    service.create(request({ items: sellLines([[P1, 100]]) }))
    expect(stock(P1)).toBe(0)
  })

  it('aynı ürünün satırları konsolide edilir: toplam stoku aşarsa her satır hata alır', () => {
    const err = thrown(() =>
      service.create(
        request({
          items: sellLines([
            [P1, 60],
            [P2, 1],
            [P1, 60]
          ])
        })
      )
    )
    expect(err.fieldErrors).toEqual({
      'items.0.quantity': ['Stok yetersiz. Mevcut stok: 100 ADET, istenen: 120 ADET.'],
      'items.2.quantity': ['Stok yetersiz. Mevcut stok: 100 ADET, istenen: 120 ADET.']
    })
    nothingWritten()
    expect(stock(P2)).toBe(50)
  })

  it('aynı ürünün satırları toplamda stoku aşmıyorsa geçer', () => {
    service.create(
      request({
        items: sellLines([
          [P1, 60],
          [P1, 40]
        ])
      })
    )
    expect(stock(P1)).toBe(0)
  })

  it('birden çok üründe yetersizlik tek hatada toplanır; geçerli kalemin stoku düşmez', () => {
    const err = thrown(() =>
      service.create(
        request({
          items: sellLines([
            [P1, 10],
            [P2, 51]
          ])
        })
      )
    )
    expect(Object.keys(err.fieldErrors ?? {})).toEqual(['items.1.quantity'])
    expect(err.fieldErrors?.['items.1.quantity']?.[0]).toContain(
      'Mevcut stok: 50 ADET, istenen: 51 ADET'
    )
    expect(stock(P1)).toBe(100)
    nothingWritten()
  })

  it('eksi bakiyeli ürün için mevcut stok eksi olarak gösterilir ve satış engellenir', () => {
    db.prepare('UPDATE Product SET stock_quantity = -3 WHERE id = ?').run(P1)
    const err = thrown(() => service.create(request({ items: sellLines([[P1, 1]]) })))
    expect(err.fieldErrors?.['items.0.quantity']?.[0]).toBe(
      'Stok yetersiz. Mevcut stok: -3 ADET, istenen: 1 ADET.'
    )
  })

  it('birim ürünün birimiyle yazılır', () => {
    db.prepare("UPDATE Product SET unit = 'KG' WHERE id = ?").run(P2)
    const err = thrown(() => service.create(request({ items: sellLines([[P2, 60]]) })))
    expect(err.fieldErrors?.['items.0.quantity']?.[0]).toContain('50 KG')
  })

  it('stok yetersizliği IPC üzerinden VALIDATION_ERROR ve alan hatası döner', async () => {
    const run = createIpcHandler('invoice:create', (r) => service.create(r))
    const result = await run(request({ items: sellLines([[P1, 500]]) }))
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { 'items.0.quantity': [expect.stringContaining('Stok yetersiz') as string] }
    })
    nothingWritten()
  })

  it('alış faturasında stok denetimi uygulanmaz', () => {
    const inv = service.create(
      request({
        type: 'PURCHASE',
        accountPartyId: SUPPLIER,
        items: sellLines([[P1, 100_000]])
      })
    )
    expect(inv.status).toBe('ISSUED')
    expect(stock(P1)).toBe(100_100)
  })

  it('stok tükenmişken satış iptali stok iadesine izin verir', () => {
    const inv = service.create(request({ items: sellLines([[P1, 100]]) }))
    expect(stock(P1)).toBe(0)
    service.cancel({ id: inv.id })
    expect(stock(P1)).toBe(100)
  })

  it('iade sonrası stok yeniden satılabilir', () => {
    const inv = service.create(request({ items: sellLines([[P1, 100]]) }))
    expect(thrown(() => service.create(request({ items: sellLines([[P1, 1]]) }))).code).toBe(
      AppErrorCode.VALIDATION_ERROR
    )
    service.cancel({ id: inv.id })
    service.create(request({ items: sellLines([[P1, 100]]) }))
    expect(stock(P1)).toBe(0)
  })

  it('alış faturasının iptali engellenmez', () => {
    const inv = service.create(
      request({ type: 'PURCHASE', accountPartyId: SUPPLIER, items: sellLines([[P1, 10]]) })
    )
    service.create(request({ items: sellLines([[P1, 110]]) }))
    expect(stock(P1)).toBe(0)
    expect(service.cancel({ id: inv.id }).status).toBe('CANCELLED')
    expect(stock(P1)).toBe(-10)
  })
})
