import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { verifySecret } from '../security/password'
import { AuthService } from './auth-service'
import { SetupService } from './setup-service'

let db: Database.Database
let session: SessionStore
let auth: AuthService

const credentials = { username: 'elif', password: 'gizli123' }

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  const users = new UserRepository(db)
  await new SetupService(db, users, new SettingRepository(db), { bcryptCost: 4 }).createInitialUser(
    credentials
  )
  session = new SessionStore(() => new Date('2026-01-01T08:00:00.000Z'))
  auth = new AuthService(db, session, users)
})

afterEach(() => {
  db.close()
})

describe('bcrypt karşılaştırması', () => {
  it('saklanan hash doğru parolayla eşleşir', async () => {
    const stored = new UserRepository(db).findByUsername('elif')
    expect(stored).not.toBeNull()
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/)
    expect(await verifySecret(credentials.password, stored?.passwordHash ?? '')).toBe(true)
  })
})

describe('AuthService.login', () => {
  it('doğru bilgilerle oturum başlatır', async () => {
    const info = await auth.login(credentials)
    expect(info).toEqual({ username: 'elif', startedAt: '2026-01-01T08:00:00.000Z' })
    expect(session.current()?.username).toBe('elif')
  })

  it('yanıtta parola veya hash bulunmaz', async () => {
    const info = await auth.login(credentials)
    expect(Object.keys(info).sort()).toEqual(['startedAt', 'username'])
    expect(JSON.stringify(info)).not.toContain('gizli123')
    expect(JSON.stringify(info)).not.toContain('$2')
  })

  it('oturum varken yeniden giriş oturumu yeniler', async () => {
    await auth.login(credentials)
    await auth.login(credentials)
    expect(session.current()?.username).toBe('elif')
  })
})

describe('AuthService.getStatus', () => {
  it('giriş öncesinde oturum yoktur', () => {
    expect(auth.getStatus()).toEqual({ session: null })
  })

  it('giriş sonrasında kullanıcı adı ve başlama zamanını verir', async () => {
    await auth.login(credentials)
    expect(auth.getStatus()).toEqual({
      session: { username: 'elif', startedAt: '2026-01-01T08:00:00.000Z' }
    })
  })
})

describe('AuthService.logout', () => {
  it('oturumu sonlandırır', async () => {
    await auth.login(credentials)
    expect(auth.logout()).toBeNull()
    expect(auth.getStatus()).toEqual({ session: null })
    expect(() => session.require()).toThrow(expect.objectContaining({ code: 'UNAUTHORIZED' }))
  })

  it('oturum yokken de hata vermez', () => {
    expect(auth.logout()).toBeNull()
    expect(auth.getStatus()).toEqual({ session: null })
  })
})

describe('auth kanalları (IPC doğrulaması ile)', () => {
  it('giriş, durum ve çıkış standart yanıtla çalışır', async () => {
    const login = createIpcHandler('auth:login', (r) => auth.login(r))
    const status = createIpcHandler('auth:get-status', () => auth.getStatus())
    const logout = createIpcHandler('auth:logout', () => auth.logout())

    expect(await login(credentials)).toMatchObject({ ok: true, data: { username: 'elif' } })
    expect(await status(undefined)).toMatchObject({
      ok: true,
      data: { session: { username: 'elif' } }
    })
    expect(await logout(undefined)).toEqual({ ok: true, data: null })
    expect(await status(undefined)).toEqual({ ok: true, data: { session: null } })
  })
})
