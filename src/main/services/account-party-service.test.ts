import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { EMPTY_ACCOUNT_PARTY_FORM } from '@shared/schemas/account-party'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountPartyService } from './account-party-service'

let db: Database.Database
let session: SessionStore
let service: AccountPartyService

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  service = new AccountPartyService(db, session)
})
afterEach(() => {
  db.close()
})

type CreateRequest = Parameters<AccountPartyService['create']>[0]
const input = (patch: Record<string, unknown> = {}): CreateRequest => ({
  ...EMPTY_ACCOUNT_PARTY_FORM,
  name: 'Örnek Ticaret',
  ...patch
})
const count = (): unknown => db.prepare('SELECT COUNT(*) AS n FROM AccountParty').get()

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
  it('kod verilmezse CARI-0001, CARI-0002 diye üretir', () => {
    expect(service.create(input()).code).toBe('CARI-0001')
    expect(service.create(input({ name: 'İkinci' })).code).toBe('CARI-0002')
  })

  it('elle verilen CARI-sayı kodu üretimi ileri alır', () => {
    service.create(input({ code: 'cari-0010' }))
    expect(service.create(input({ name: 'B' })).code).toBe('CARI-0011')
  })

  it('kodu büyük harfe çevirir; aynı kod için ALREADY_EXISTS ve alan hatası verir', () => {
    expect(service.create(input({ code: 'abc-1' })).code).toBe('ABC-1')
    const err = thrown(() => service.create(input({ code: 'ABC-1', name: 'Başka' })))
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toHaveProperty('code')
  })

  it('bakiyeler girdide gelse de 0 başlar', () => {
    const record = service.create({ ...input(), alacakBakiye: 999, borcBakiye: 5 } as never)
    expect(record).toMatchObject({ alacakBakiye: 0, borcBakiye: 0 })
  })

  it('boş isteğe bağlı alanları null saklar', () => {
    expect(service.create(input())).toMatchObject({ phone: null, email: null, taxNumber: null })
  })
})

describe('update', () => {
  it('alanları günceller, boş kodda mevcut kodu korur', () => {
    const created = service.create(input())
    const updated = service.update({ ...input({ name: 'Yeni Ad', type: 'BOTH' }), id: created.id })
    expect(updated).toMatchObject({ name: 'Yeni Ad', type: 'BOTH', code: 'CARI-0001' })
  })

  it('bakiyeleri değiştirmez', () => {
    const { id } = service.create(input())
    db.prepare('UPDATE AccountParty SET alacak_bakiye = 700, borc_bakiye = 20 WHERE id = ?').run(id)
    const updated = service.update({
      ...input({ name: 'Yeni' }),
      id,
      alacakBakiye: 0,
      borcBakiye: 0
    } as never)
    expect(updated).toMatchObject({ alacakBakiye: 700, borcBakiye: 20 })
  })

  it('başka carinin kodunu reddeder, kendi kodunu kabul eder', () => {
    const a = service.create(input())
    const b = service.create(input({ name: 'B' }))
    expect(thrown(() => service.update({ ...input({ code: a.code ?? '' }), id: b.id })).code).toBe(
      AppErrorCode.ALREADY_EXISTS
    )
    expect(service.update({ ...input({ code: b.code ?? '' }), id: b.id }).id).toBe(b.id)
  })

  it('olmayan kayıtta NOT_FOUND verir', () => {
    expect(thrown(() => service.update({ ...input(), id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('getById', () => {
  it('kaydı döner, yoksa NOT_FOUND verir', () => {
    const { id } = service.create(input())
    expect(service.getById({ id }).name).toBe('Örnek Ticaret')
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

  it('pasif cari varsayılan listede görünmez; kodu yeniden kullanılmaz', () => {
    const { id } = service.create(input())
    service.archive({ id })
    expect(service.list({}).total).toBe(0)
    expect(service.list({ isActive: 'all' }).total).toBe(1)
    expect(service.create(input({ name: 'B' })).code).toBe('CARI-0002')
  })

  it('olmayan kayıtta NOT_FOUND verir', () => {
    expect(thrown(() => service.archive({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('activate', () => {
  it('pasif cariyi yeniden aktif eder; kod ve kayıt aynı kalır, tekrar çağrı aynı sonucu verir', () => {
    const { id, code } = service.create(input())
    service.archive({ id })
    expect(service.activate({ id })).toMatchObject({ id, code, isActive: true })
    expect(service.activate({ id }).isActive).toBe(true)
    expect(service.list({}).total).toBe(1)
    expect(count()).toEqual({ n: 1 })
  })

  it('olmayan kayıtta NOT_FOUND verir', () => {
    expect(thrown(() => service.activate({ id: 99 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('list', () => {
  it('varsayılanları uygular ve sayfalama bilgisini döner', () => {
    service.create(input())
    expect(service.list({})).toMatchObject({ total: 1, page: 1, pageSize: 50 })
  })

  it('arama ve tür süzgeci çalışır', () => {
    service.create(input({ name: 'Çelik Market' }))
    service.create(input({ name: 'Beta Tedarik', type: 'SUPPLIER' }))
    expect(service.list({ search: 'beta' }).items.map((i) => i.name)).toEqual(['Beta Tedarik'])
    expect(service.list({ type: 'CUSTOMER' }).total).toBe(1)
  })
})

describe('IPC kanalları', () => {
  const create = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('account-party:create', (r) => service.create(r))
  const list = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('account-party:list', (r) => service.list(r))

  it('beş kanal sözleşmede tanımlıdır', () => {
    for (const ch of ['list', 'get-by-id', 'create', 'update', 'archive']) {
      expect(ipcContract).toHaveProperty(`account-party:${ch}`)
    }
  })

  it('geçersiz alanlar VALIDATION_ERROR ve Türkçe alan hatası döner', async () => {
    const result = await create()({ ...EMPTY_ACCOUNT_PARTY_FORM, name: 'A' })
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { name: ['Cari adı en az 2 karakter olmalı'] }
    })
  })

  it('bakiye alanı içeren istek reddedilir, kayıt oluşmaz', async () => {
    const result = await create()({ ...EMPTY_ACCOUNT_PARTY_FORM, name: 'Örnek', alacakBakiye: 100 })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(count()).toEqual({ n: 0 })
  })

  it('geçerli istek kaydı oluşturur; liste varsayılanlarını doldurur', async () => {
    expect(await create()({ ...EMPTY_ACCOUNT_PARTY_FORM, name: 'Örnek' })).toMatchObject({
      ok: true
    })
    expect(await list()({})).toMatchObject({ ok: true, data: { total: 1, page: 1, pageSize: 50 } })
  })

  it('sayfa boyutu üst sınırı aşılamaz', async () => {
    expect(await list()({ pageSize: 1000 })).toMatchObject({ ok: false })
  })

  it('servis hatası kodu ve mesajıyla iletilir', async () => {
    session.end()
    expect(await create()({ ...EMPTY_ACCOUNT_PARTY_FORM, name: 'Örnek' })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
  })
})
