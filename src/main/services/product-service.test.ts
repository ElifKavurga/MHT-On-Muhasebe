import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { EMPTY_PRODUCT_FORM } from '@shared/schemas/product'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { ProductService } from './product-service'

let db: Database.Database
let session: SessionStore
let service: ProductService

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  service = new ProductService(db, session)
})
afterEach(() => {
  db.close()
})

type CreateRequest = Parameters<ProductService['create']>[0]
const input = (patch: Record<string, unknown> = {}): CreateRequest => ({
  ...EMPTY_PRODUCT_FORM,
  name: 'Kalem',
  ...patch
})
const count = (): unknown => db.prepare('SELECT COUNT(*) AS n FROM Product').get()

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
  it('oturum yoksa her işlem UNAUTHORIZED verir', () => {
    session.end()
    const calls = [
      () => service.list({}),
      () => service.getById({ id: 1 }),
      () => service.create(input()),
      () => service.update({ ...input(), id: 1 }),
      () => service.archive({ id: 1 })
    ]
    for (const call of calls) expect(thrown(call).code).toBe(AppErrorCode.UNAUTHORIZED)
    expect(count()).toEqual({ n: 0 })
  })
})

describe('create', () => {
  it('kod verilmezse STK-0001, STK-0002 diye üretir', () => {
    expect(service.create(input()).code).toBe('STK-0001')
    expect(service.create(input({ name: 'İkinci' })).code).toBe('STK-0002')
  })

  it('elle verilen STK-sayı kodu üretimi ileri alır', () => {
    service.create(input({ code: 'stk-0010' }))
    expect(service.create(input({ name: 'B' })).code).toBe('STK-0011')
  })

  it('kodu büyük harfe çevirir; aynı kod için ALREADY_EXISTS ve alan hatası verir', () => {
    expect(service.create(input({ code: 'abc-1' })).code).toBe('ABC-1')
    const err = thrown(() => service.create(input({ code: 'ABC-1', name: 'Başka' })))
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toHaveProperty('code')
  })

  it('stok miktarı girdide gelse de 0 başlar', () => {
    const record = service.create({ ...input(), stockQuantity: 99 } as never)
    expect(record.stockQuantity).toBe(0)
  })

  it('boş barkodu null saklar; iki ürün boş barkodla çakışmaz', () => {
    expect(service.create(input()).barcode).toBeNull()
    expect(service.create(input({ name: 'B' })).barcode).toBeNull()
  })

  it('başka üründe kayıtlı barkod için ALREADY_EXISTS ve barkod alan hatası verir', () => {
    service.create(input({ barcode: '8690000000017' }))
    const err = thrown(() => service.create(input({ name: 'B', barcode: '8690000000017' })))
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toHaveProperty('barcode')
    expect(count()).toEqual({ n: 1 })
  })

  it('fiyatları kuruş olarak saklar', () => {
    const record = service.create(input({ purchasePrice: 1250, salePrice: 2000, vatRate: 10 }))
    expect(record).toMatchObject({ purchasePrice: 1250, salePrice: 2000, vatRate: 10 })
  })
})

describe('update', () => {
  it('alanları günceller, boş kodda mevcut kodu korur', () => {
    const created = service.create(input())
    const updated = service.update({ ...input({ name: 'Yeni Ad', unit: 'KG' }), id: created.id })
    expect(updated).toMatchObject({ name: 'Yeni Ad', unit: 'KG', code: 'STK-0001' })
  })

  it('stok miktarını değiştirmez', () => {
    const { id } = service.create(input())
    db.prepare('UPDATE Product SET stock_quantity = 40 WHERE id = ?').run(id)
    const updated = service.update({ ...input({ name: 'Yeni' }), id, stockQuantity: 0 } as never)
    expect(updated.stockQuantity).toBe(40)
  })

  it('başka ürünün kodunu veya barkodunu reddeder, kendininkini kabul eder', () => {
    const a = service.create(input({ barcode: '1111' }))
    const b = service.create(input({ name: 'B', barcode: '2222' }))
    expect(thrown(() => service.update({ ...input({ code: a.code ?? '' }), id: b.id })).code).toBe(
      AppErrorCode.ALREADY_EXISTS
    )
    expect(thrown(() => service.update({ ...input({ barcode: '1111' }), id: b.id })).code).toBe(
      AppErrorCode.ALREADY_EXISTS
    )
    expect(service.update({ ...input({ code: b.code ?? '', barcode: '2222' }), id: b.id }).id).toBe(
      b.id
    )
  })

  it('barkodu silmek serbesttir', () => {
    const { id } = service.create(input({ barcode: '1111' }))
    expect(service.update({ ...input(), id }).barcode).toBeNull()
  })

  it('olmayan kayıtta NOT_FOUND verir', () => {
    expect(thrown(() => service.update({ ...input(), id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('getById', () => {
  it('kaydı döner, yoksa NOT_FOUND verir', () => {
    const { id } = service.create(input())
    expect(service.getById({ id }).name).toBe('Kalem')
    expect(thrown(() => service.getById({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('archive', () => {
  it('fiziksel silmez, pasife alır; tekrar çağrı aynı sonucu verir', () => {
    const { id } = service.create(input())
    expect(service.archive({ id }).isActive).toBe(false)
    expect(service.archive({ id }).isActive).toBe(false)
    expect(count()).toEqual({ n: 1 })
  })

  it('pasif ürün varsayılan listede görünmez; kodu yeniden kullanılmaz', () => {
    const { id } = service.create(input())
    service.archive({ id })
    expect(service.list({}).total).toBe(0)
    expect(service.list({ isActive: 'all' }).total).toBe(1)
    expect(service.create(input({ name: 'B' })).code).toBe('STK-0002')
  })

  it('olmayan kayıtta NOT_FOUND verir', () => {
    expect(thrown(() => service.archive({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('list', () => {
  it('varsayılanları uygular ve sayfalama bilgisini döner', () => {
    service.create(input())
    expect(service.list({})).toMatchObject({ total: 1, page: 1, pageSize: 50 })
  })

  it('arama ve birim süzgeci çalışır', () => {
    service.create(input({ name: 'Çelik Kalem', barcode: '8690001' }))
    service.create(input({ name: 'Beta Boya', unit: 'KG' }))
    expect(service.list({ search: 'beta' }).items.map((i) => i.name)).toEqual(['Beta Boya'])
    expect(service.list({ search: '8690' }).total).toBe(1)
    expect(service.list({ unit: 'KG' }).total).toBe(1)
  })
})

describe('IPC kanalları', () => {
  const create = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('product:create', (r) => service.create(r))
  const list = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('product:list', (r) => service.list(r))

  it('beş kanal sözleşmede tanımlıdır', () => {
    for (const ch of ['list', 'get-by-id', 'create', 'update', 'archive']) {
      expect(ipcContract).toHaveProperty(`product:${ch}`)
    }
  })

  it('geçersiz alanlar VALIDATION_ERROR ve Türkçe alan hatası döner', async () => {
    const result = await create()({ ...EMPTY_PRODUCT_FORM, name: 'K', vatRate: 18 })
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { name: ['Ürün adı en az 2 karakter olmalı'] }
    })
  })

  it('stok miktarı içeren istek reddedilir, kayıt oluşmaz', async () => {
    const result = await create()({ ...EMPTY_PRODUCT_FORM, name: 'Kalem', stockQuantity: 5 })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(count()).toEqual({ n: 0 })
  })

  it('sadece adla da oluşturur (varsayılanlar şemadan gelir); liste varsayılanlarını doldurur', async () => {
    expect(await create()({ name: 'Kalem' })).toMatchObject({
      ok: true,
      data: { unit: 'ADET', vatRate: 20, code: 'STK-0001' }
    })
    expect(await list()({})).toMatchObject({ ok: true, data: { total: 1, page: 1, pageSize: 50 } })
  })

  it('sayfa boyutu üst sınırı aşılamaz', async () => {
    expect(await list()({ pageSize: 1000 })).toMatchObject({ ok: false })
  })

  it('barkod çakışması ALREADY_EXISTS olarak iletilir', async () => {
    await create()({ name: 'Ürün A', barcode: '1111' })
    expect(await create()({ name: 'Ürün B', barcode: '1111' })).toMatchObject({
      ok: false,
      code: 'ALREADY_EXISTS',
      fieldErrors: { barcode: ['Bu barkod başka bir üründe kullanılıyor'] }
    })
  })

  it('oturum yoksa UNAUTHORIZED iletilir', async () => {
    session.end()
    expect(await create()({ name: 'Kalem' })).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
  })
})
