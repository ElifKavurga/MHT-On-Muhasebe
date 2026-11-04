import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import type { Logger } from '../logging/file-logger'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { loginRequestSchema } from '@shared/schemas/auth'
import { AuthService } from './auth-service'
import { SetupService } from './setup-service'

const GENERIC_MESSAGE = 'Kullanıcı adı veya parola hatalı. Bilgileri kontrol edip tekrar deneyin.'
const credentials = { username: 'elif', password: 'gizli123' }

interface LogCall {
  level: 'info' | 'warn' | 'error'
  message: string
  context?: unknown
}

let db: Database.Database
let session: SessionStore
let auth: AuthService
let logs: LogCall[]

const recordingLogger = (): Logger => ({
  info: (message, context) => logs.push({ level: 'info', message, context }),
  warn: (message, context) => logs.push({ level: 'warn', message, context }),
  error: (message, context) => logs.push({ level: 'error', message, context })
})

beforeEach(async () => {
  logs = []
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  const users = new UserRepository(db)
  await new SetupService(db, users, new SettingRepository(db), { bcryptCost: 4 }).createInitialUser(
    credentials
  )
  session = new SessionStore()
  auth = new AuthService(db, session, users, { logger: recordingLogger() })
})

afterEach(() => {
  db.close()
})

const loginChannel = (service: AuthService = auth) =>
  createIpcHandler('auth:login', (r) => service.login(r))

describe('yanlış kimlik bilgileri', () => {
  it('yanlış parola UNAUTHORIZED ve genel Türkçe mesaj döndürür', async () => {
    const result = await loginChannel()({ username: 'elif', password: 'yanlis-parola' })
    expect(result).toEqual({ ok: false, code: 'UNAUTHORIZED', message: GENERIC_MESSAGE })
  })

  it('var olmayan kullanıcı adı da aynı yanıtı verir', async () => {
    const result = await loginChannel()({ username: 'yok-boyle-biri', password: 'gizli123' })
    expect(result).toEqual({ ok: false, code: 'UNAUTHORIZED', message: GENERIC_MESSAGE })
  })

  it('hangisinin yanlış olduğunu ele vermez: iki durumun yanıtı birebir aynıdır', async () => {
    const wrongPassword = await loginChannel()({ username: 'elif', password: 'yanlis' })
    const wrongUser = await loginChannel()({ username: 'baskasi', password: 'gizli123' })
    expect(wrongUser).toEqual(wrongPassword)
    const text = JSON.stringify(wrongPassword).toLowerCase()
    expect(text).not.toContain('bulunamadı')
    expect(text).toContain('kullanıcı adı veya parola')
  })

  it('başarısız girişte oturum açılmaz', async () => {
    await loginChannel()({ username: 'elif', password: 'yanlis' })
    await loginChannel()({ username: 'yok', password: 'gizli123' })
    expect(session.current()).toBeNull()
    expect(auth.getStatus()).toEqual({ session: null })
  })

  it('başarısız deneme açık oturumu sonlandırmaz ve yenisini başlatmaz', async () => {
    await auth.login(credentials)
    const before = session.current()
    await loginChannel()({ username: 'elif', password: 'yanlis' })
    expect(session.current()).toBe(before)
  })

  it('kullanıcı adı büyük/küçük harfe duyarlıdır', async () => {
    const result = await loginChannel()({ username: 'ELIF', password: 'gizli123' })
    expect(result).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
  })

  it('doğru parola sonraki girişi etkilenmeden kabul edilir', async () => {
    await loginChannel()({ username: 'elif', password: 'yanlis' })
    const result = await loginChannel()(credentials)
    expect(result).toMatchObject({ ok: true, data: { username: 'elif' } })
  })
})

describe('boş alanlar (Zod şeması)', () => {
  it('boş kullanıcı adı alan seviyesinde Türkçe hata verir', () => {
    const parsed = loginRequestSchema.safeParse({ username: '', password: 'gizli123' })
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['username', 'Kullanıcı adını girin']
    ])
  })

  it('yalnızca boşluktan oluşan kullanıcı adı boş sayılır', () => {
    expect(loginRequestSchema.safeParse({ username: '   ', password: 'x' }).success).toBe(false)
  })

  it('boş parola alan seviyesinde Türkçe hata verir', () => {
    const parsed = loginRequestSchema.safeParse({ username: 'elif', password: '' })
    expect(parsed.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['password', 'Parolayı girin']
    ])
  })

  it('iki alan da boşsa iki hata birlikte döner', () => {
    const parsed = loginRequestSchema.safeParse({ username: '', password: '' })
    expect(parsed.error?.issues.map((i) => i.path.join('.')).sort()).toEqual([
      'password',
      'username'
    ])
  })
})

describe('boş alanlar (IPC katmanı)', () => {
  it.each([
    ['boş kullanıcı adı', { username: '', password: 'gizli123' }, ['username']],
    ['boş parola', { username: 'elif', password: '' }, ['password']],
    ['iki alan boş', { username: '', password: '' }, ['password', 'username']],
    ['alanlar eksik', {}, ['password', 'username']]
  ])('%s: VALIDATION_ERROR döner ve servise ulaşmaz', async (_name, payload, fields) => {
    const handler = vi.fn(() => ({ username: 'x', startedAt: 'y' }))
    const result = await createIpcHandler('auth:login', handler)(payload)
    expect(handler).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe('VALIDATION_ERROR')
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(fields)
    expect(session.current()).toBeNull()
  })

  it('alan hataları Türkçe mesaj taşır', async () => {
    const result = await loginChannel()({ username: '', password: '' })
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { username: ['Kullanıcı adını girin'], password: ['Parolayı girin'] }
    })
  })

  it('beklenmeyen alan içeren veya hatalı türde istek servise ulaşmaz', async () => {
    const handler = vi.fn(() => ({ username: 'x', startedAt: 'y' }))
    const channel = createIpcHandler('auth:login', handler)
    expect(await channel({ ...credentials, extra: 1 })).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await channel({ username: 1, password: 2 })).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await channel(null)).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('günlükler', () => {
  const failedAttempts = async (): Promise<void> => {
    await loginChannel()({ username: 'elif', password: 'yanlis-parola-123' })
    await loginChannel()({ username: 'gizli-kullanici', password: 'baska-parola-456' })
  }

  it('başarısız girişler yalnızca uyarı olayı ve kod yazar', async () => {
    await failedAttempts()
    expect(logs).toEqual([
      { level: 'warn', message: 'Giriş başarısız', context: { code: 'LOGIN_FAILED' } },
      { level: 'warn', message: 'Giriş başarısız', context: { code: 'LOGIN_FAILED' } }
    ])
  })

  it('günlükte parola, kullanıcı adı veya hash bulunmaz', async () => {
    await failedAttempts()
    await auth.login(credentials)
    auth.logout()
    const text = JSON.stringify(logs)
    for (const secret of [
      'yanlis-parola-123',
      'baska-parola-456',
      'gizli-kullanici',
      'gizli123',
      'elif',
      '$2'
    ]) {
      expect(text).not.toContain(secret)
    }
  })

  it('IPC doğrulama hatasında günlüğe hiçbir şey yazılmaz', async () => {
    await createIpcHandler(
      'auth:login',
      (r) => auth.login(r),
      recordingLogger()
    )({
      username: 'elif',
      password: ''
    })
    expect(logs).toEqual([])
  })
})
