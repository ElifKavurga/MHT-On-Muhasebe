import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { COMPANY_SETTING_KEYS, EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { CompanyService } from './company-service'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const info = {
  title: 'MHT Ticaret',
  taxNo: '1234567890',
  taxOffice: 'Kadıköy',
  address: 'Moda Cad. 1',
  phone: '0532 123 45 67',
  email: 'info@mht.com',
  logo: PNG
}

let db: Database.Database
let session: SessionStore
let service: CompanyService

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  service = new CompanyService(db, session)
})
afterEach(() => {
  db.close()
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
  it('oturum yoksa okuma ve yazma UNAUTHORIZED verir, hiçbir şey yazılmaz', () => {
    session.end()
    expect(thrown(() => service.get()).code).toBe(AppErrorCode.UNAUTHORIZED)
    expect(thrown(() => service.update(info)).code).toBe(AppErrorCode.UNAUTHORIZED)
    expect(db.prepare('SELECT COUNT(*) AS n FROM Setting').get()).toEqual({ n: 0 })
  })
})

describe('get', () => {
  it('hiç kayıt yoksa tüm alanlar boş metin döner', () => {
    expect(service.get()).toEqual(EMPTY_COMPANY_INFO)
  })

  it('kurulum sihirbazının yazdığı Setting anahtarlarını okur', () => {
    const repo = new SettingRepository(db)
    repo.set(COMPANY_SETTING_KEYS.title, 'Sihirbaz Ltd')
    repo.set(COMPANY_SETTING_KEYS.taxNo, '1234567890')
    expect(service.get()).toMatchObject({ title: 'Sihirbaz Ltd', taxNo: '1234567890', phone: '' })
  })
})

describe('update', () => {
  it('tüm alanları yazar ve güncel bilgiyi döner', () => {
    expect(service.update(info)).toEqual(info)
    expect(service.get()).toEqual(info)
  })

  it('üzerine yazar; logoyu kaldırmak boş metin yazar', () => {
    service.update(info)
    service.update({ ...info, title: 'Yeni Unvan', logo: '' })
    expect(service.get()).toMatchObject({ title: 'Yeni Unvan', logo: '', taxNo: '1234567890' })
  })

  it('yalnızca company. önekli yedi anahtar yazar', () => {
    service.update(info)
    const keys = db.prepare('SELECT key FROM Setting ORDER BY key').all() as { key: string }[]
    expect(keys.map((k) => k.key)).toEqual(Object.values(COMPANY_SETTING_KEYS).sort())
  })

  it('hata olursa hiçbir alan yazılmaz (tek transaction)', () => {
    service.update(info)
    db.exec(`CREATE TRIGGER fail_phone BEFORE UPDATE ON Setting
      WHEN NEW.key = '${COMPANY_SETTING_KEYS.phone}'
      BEGIN SELECT RAISE(ABORT, 'yazma hatası'); END;`)
    expect(() =>
      service.update({ ...info, title: 'Değişmemeli', phone: '0212 000 00 00' })
    ).toThrow()
    expect(service.get()).toEqual(info)
  })
})

describe('IPC kanalları', () => {
  const update = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('company:update', (r) => service.update(r))
  const get = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('company:get', () => service.get())

  it('kanallar sözleşmede tanımlıdır', () => {
    expect(ipcContract).toHaveProperty('company:get')
    expect(ipcContract).toHaveProperty('company:update')
  })

  it('geçersiz alanlar VALIDATION_ERROR ve Türkçe alan hatası döner, kayıt değişmez', async () => {
    const result = await update()({ ...info, title: 'A', email: 'x@', taxNo: '123' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    const errors = (result as { fieldErrors: Record<string, string[]> }).fieldErrors
    expect(errors.title?.[0]).toBe('Unvan en az 2 karakter olmalı')
    expect(errors.email?.[0]).toContain('E-posta adresi geçerli değil')
    expect(errors.taxNo?.[0]).toContain('10 haneli')
    expect(service.get()).toEqual(EMPTY_COMPANY_INFO)
  })

  it('SVG veya aşırı büyük logoyu reddeder', async () => {
    expect(await update()({ ...info, logo: 'data:image/svg+xml;base64,AAAA' })).toMatchObject({
      ok: false,
      fieldErrors: { logo: [expect.any(String) as string] }
    })
  })

  it('geçerli istek kaydeder; get güncel değeri döner', async () => {
    expect(await update()(info)).toMatchObject({ ok: true, data: info })
    expect(await get()(undefined)).toMatchObject({ ok: true, data: info })
  })

  it('oturum yoksa UNAUTHORIZED iletilir', async () => {
    session.end()
    expect(await get()(undefined)).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
    expect(await update()(info)).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
  })
})
