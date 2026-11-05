import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { EMPTY_CASH_ACCOUNT_FORM } from '@shared/schemas/cash-account'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { CashAccountService } from './cash-account-service'

const IBAN = 'TR330006100519786457841326'
const KASA_BANKA_MESAJI =
  'Kasa hesabında banka bilgisi olmaz; türü banka veya POS yapın ya da alanı boşaltın'

let db: Database.Database
let session: SessionStore
let service: CashAccountService

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  service = new CashAccountService(db, session)
})
afterEach(() => {
  db.close()
})

type CreateRequest = Parameters<CashAccountService['create']>[0]
const input = (patch: Record<string, unknown> = {}): CreateRequest => ({
  ...EMPTY_CASH_ACCOUNT_FORM,
  name: 'Ana kasa',
  ...patch
})
const count = (): unknown => db.prepare('SELECT COUNT(*) AS n FROM CashAccount').get()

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
  it('kod verilmezse KSA-0001, KSA-0002 diye üretir', () => {
    expect(service.create(input()).code).toBe('KSA-0001')
    expect(service.create(input({ name: 'İkinci' })).code).toBe('KSA-0002')
  })

  it('elle verilen KSA-sayı kodu üretimi ileri alır', () => {
    service.create(input({ code: 'ksa-0010' }))
    expect(service.create(input({ name: 'İkinci' })).code).toBe('KSA-0011')
  })

  it('kodu büyük harfe çevirir; aynı kod için ALREADY_EXISTS ve alan hatası verir', () => {
    expect(service.create(input({ code: 'abc-1' })).code).toBe('ABC-1')
    const err = thrown(() => service.create(input({ code: 'ABC-1', name: 'Başka' })))
    expect(err.code).toBe(AppErrorCode.ALREADY_EXISTS)
    expect(err.fieldErrors).toHaveProperty('code')
  })

  it('bakiye girdide gelse de 0 başlar', () => {
    const record = service.create({ ...input(), balance: 99_900 } as never)
    expect(record.balance).toBe(0)
  })

  it('banka bilgilerini saklar, boş alanları null yapar', () => {
    const bank = service.create(
      input({ type: 'BANK', bankName: 'Örnek Bankası', iban: IBAN, accountNumber: '' })
    )
    expect(bank).toMatchObject({ bankName: 'Örnek Bankası', iban: IBAN, accountNumber: null })
    expect(service.create(input({ name: 'Kasa 2' }))).toMatchObject({ bankName: null, iban: null })
  })
})

describe('update', () => {
  it('alanları günceller, boş kodda mevcut kodu korur', () => {
    const created = service.create(input())
    const updated = service.update({
      ...input({ name: 'Yeni ad', type: 'BANK', bankName: 'X Bankası' }),
      id: created.id
    })
    expect(updated).toMatchObject({ name: 'Yeni ad', type: 'BANK', code: 'KSA-0001' })
  })

  it('bakiyeyi değiştirmez', () => {
    const { id } = service.create(input())
    db.prepare('UPDATE CashAccount SET balance = 70000 WHERE id = ?').run(id)
    const updated = service.update({ ...input({ name: 'Yeni' }), id, balance: 0 } as never)
    expect(updated.balance).toBe(70_000)
  })

  it('başka hesabın kodunu reddeder, kendi kodunu kabul eder', () => {
    const a = service.create(input())
    const b = service.create(input({ name: 'İkinci' }))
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
    expect(service.getById({ id }).name).toBe('Ana kasa')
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

  it('pasif hesap varsayılan listede görünmez; kodu yeniden kullanılmaz', () => {
    const { id } = service.create(input())
    service.archive({ id })
    expect(service.list({}).total).toBe(0)
    expect(service.list({ isActive: 'all' }).total).toBe(1)
    expect(service.create(input({ name: 'İkinci' })).code).toBe('KSA-0002')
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

  it('arama ve tür süzgeci çalışır', () => {
    service.create(input({ name: 'Çelik kasa' }))
    service.create(input({ name: 'Beta banka', type: 'BANK', bankName: 'Örnek Bankası' }))
    expect(service.list({ search: 'beta' }).items.map((i) => i.name)).toEqual(['Beta banka'])
    expect(service.list({ search: 'Örnek Bankası' }).total).toBe(1)
    expect(service.list({ type: 'CASH' }).total).toBe(1)
  })
})

describe('IPC kanalları', () => {
  const create = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('cash-account:create', (r) => service.create(r))
  const update = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('cash-account:update', (r) => service.update(r))
  const list = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('cash-account:list', (r) => service.list(r))

  it('beş kanal sözleşmede tanımlıdır', () => {
    for (const ch of ['list', 'get-by-id', 'create', 'update', 'archive']) {
      expect(ipcContract).toHaveProperty(`cash-account:${ch}`)
    }
  })

  it('geçersiz alanlar VALIDATION_ERROR ve Türkçe alan hatası döner', async () => {
    const result = await create()({ ...EMPTY_CASH_ACCOUNT_FORM, name: 'K' })
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { name: ['Hesap adı en az 2 karakter olmalı'] }
    })
  })

  it('geçersiz IBAN ve kasada banka bilgisi alan hatası verir', async () => {
    expect(
      await create()({ ...EMPTY_CASH_ACCOUNT_FORM, name: 'Banka', type: 'BANK', iban: 'TR12' })
    ).toMatchObject({
      ok: false,
      fieldErrors: { iban: [expect.stringContaining('IBAN geçerli değil')] }
    })
    expect(
      await create()({ ...EMPTY_CASH_ACCOUNT_FORM, name: 'Kasa', bankName: 'X Bankası' })
    ).toMatchObject({ ok: false, fieldErrors: { bankName: [KASA_BANKA_MESAJI] } })
    expect(count()).toEqual({ n: 0 })
  })

  it('bakiye içeren istek reddedilir, kayıt oluşmaz', async () => {
    const result = await create()({ ...EMPTY_CASH_ACCOUNT_FORM, name: 'Kasa', balance: 100 })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    expect(count()).toEqual({ n: 0 })
  })

  it('güncelleme isteği de bakiye kabul etmez ve kasa kuralını uygular', async () => {
    const { id } = service.create(input())
    expect(
      await update()({ ...EMPTY_CASH_ACCOUNT_FORM, id, name: 'Kasa', balance: 5 })
    ).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(
      await update()({ ...EMPTY_CASH_ACCOUNT_FORM, id, name: 'Kasa', iban: IBAN })
    ).toMatchObject({ ok: false, fieldErrors: { iban: [KASA_BANKA_MESAJI] } })
  })

  it('geçerli istek kaydı oluşturur; liste varsayılanlarını doldurur', async () => {
    expect(await create()({ name: 'Ana kasa', type: 'CASH' })).toMatchObject({
      ok: true,
      data: { code: 'KSA-0001', balance: 0 }
    })
    expect(await list()({})).toMatchObject({ ok: true, data: { total: 1, page: 1, pageSize: 50 } })
  })

  it('sayfa boyutu üst sınırı aşılamaz', async () => {
    expect(await list()({ pageSize: 1000 })).toMatchObject({ ok: false })
  })

  it('oturum yoksa UNAUTHORIZED iletilir', async () => {
    session.end()
    expect(await create()({ name: 'Ana kasa', type: 'CASH' })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
  })
})
