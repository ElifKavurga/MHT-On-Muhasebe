import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { SettingService } from './setting-service'

let db: Database.Database
let service: SettingService
let session: SessionStore

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  service = new SettingService(db, session)
})

afterEach(() => {
  db.close()
})

describe('SettingRepository', () => {
  it('olmayan anahtar için null döner', () => {
    expect(new SettingRepository(db).get('yok')).toBeNull()
  })

  it('yazar, günceller ve updated_at UTC ISO olarak saklar', () => {
    const repo = new SettingRepository(db)
    repo.set('tema', 'acik')
    repo.set('tema', 'koyu')
    expect(repo.get('tema')).toBe('koyu')
    const row = db.prepare("SELECT updated_at FROM Setting WHERE key = 'tema'").get() as {
      updated_at: string
    }
    expect(row.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
    expect(db.prepare('SELECT COUNT(*) AS c FROM Setting').get()).toEqual({ c: 1 })
  })
})

describe('SettingService', () => {
  it('yazılan değeri okur', () => {
    expect(service.set({ key: 'firma.adi', value: 'MHT' })).toEqual({
      key: 'firma.adi',
      value: 'MHT'
    })
    expect(service.get({ key: 'firma.adi' })).toEqual({ key: 'firma.adi', value: 'MHT' })
  })

  it('olmayan ayarı null döner', () => {
    expect(service.get({ key: 'yok' })).toEqual({ key: 'yok', value: null })
  })
})

describe('setting kanalları (IPC doğrulaması ile)', () => {
  it('oturum yokken okuma ve yazma UNAUTHORIZED döner, veri yazılmaz', async () => {
    session.end()
    const set = createIpcHandler('setting:set', (r) => service.set(r))
    const get = createIpcHandler('setting:get', (r) => service.get(r))
    const unauthorized = { ok: false, code: 'UNAUTHORIZED' }
    expect(await set({ key: 'para.birimi', value: 'TRY' })).toMatchObject(unauthorized)
    expect(await get({ key: 'para.birimi' })).toMatchObject(unauthorized)
    expect(new SettingRepository(db).get('para.birimi')).toBeNull()
  })

  it('set ve get uçtan uca çalışır', async () => {
    const set = createIpcHandler('setting:set', (r) => service.set(r))
    const get = createIpcHandler('setting:get', (r) => service.get(r))
    expect(await set({ key: 'para.birimi', value: 'TRY' })).toEqual({
      ok: true,
      data: { key: 'para.birimi', value: 'TRY' }
    })
    expect(await get({ key: 'para.birimi' })).toEqual({
      ok: true,
      data: { key: 'para.birimi', value: 'TRY' }
    })
  })

  it('geçersiz anahtarı ve fazla alanı reddeder, veri yazılmaz', async () => {
    const set = createIpcHandler('setting:set', (r) => service.set(r))
    expect(await set({ key: 'Büyük Harf', value: 'x' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await set({ key: 'ok', value: 'x', ekstra: 1 })).toMatchObject({ ok: false })
    expect(await set({ key: 'ok', value: 5 })).toMatchObject({ ok: false })
    expect(db.prepare('SELECT COUNT(*) AS c FROM Setting').get()).toEqual({ c: 0 })
  })
})
