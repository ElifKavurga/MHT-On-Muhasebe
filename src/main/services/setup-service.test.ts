import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import { UserRepository } from '../repositories/user-repository'
import { SetupService } from './setup-service'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
})

afterEach(() => {
  db.close()
})

const addUser = (username: string): void => {
  db.prepare('INSERT INTO User (username, password_hash) VALUES (?, ?)').run(username, 'test-hash')
}

describe('UserRepository', () => {
  it('kullanıcı yokken sayı 0, hasUser false', () => {
    const repo = new UserRepository(db)
    expect(repo.count()).toBe(0)
    expect(repo.hasUser()).toBe(false)
  })

  it('kullanıcı eklenince sayıyı ve hasUser değerini günceller', () => {
    const repo = new UserRepository(db)
    addUser('elif')
    expect(repo.count()).toBe(1)
    expect(repo.hasUser()).toBe(true)
  })
})

describe('SetupService', () => {
  it('kullanıcı yoksa kurulum tamamlanmamıştır', () => {
    expect(new SetupService(db).getStatus()).toEqual({ isSetupComplete: false })
  })

  it('kullanıcı varsa kurulum tamamlanmıştır', () => {
    const service = new SetupService(db)
    addUser('elif')
    expect(service.getStatus()).toEqual({ isSetupComplete: true })
  })

  it('yanıt kullanıcı verisi içermez', () => {
    addUser('elif')
    expect(Object.keys(new SetupService(db).getStatus())).toEqual(['isSetupComplete'])
  })
})

describe('auth:check-setup-status kanalı (IPC doğrulaması ile)', () => {
  it('standart yanıtla kurulum durumunu döndürür', async () => {
    const service = new SetupService(db)
    const run = createIpcHandler('auth:check-setup-status', () => service.getStatus())
    expect(await run(undefined)).toEqual({ ok: true, data: { isSetupComplete: false } })
    addUser('elif')
    expect(await run(undefined)).toEqual({ ok: true, data: { isSetupComplete: true } })
  })

  it('beklenmeyen yükü reddeder', async () => {
    const service = new SetupService(db)
    const run = createIpcHandler('auth:check-setup-status', () => service.getStatus())
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('veritabanı hatasında ayrıntı sızdırmadan INTERNAL_ERROR döner', async () => {
    const run = createIpcHandler('auth:check-setup-status', () => new SetupService(db).getStatus())
    db.exec('DROP TABLE User')
    const result = await run(undefined)
    expect(result).toMatchObject({ ok: false, code: 'INTERNAL_ERROR' })
    expect(JSON.stringify(result)).not.toContain('User')
  })
})
