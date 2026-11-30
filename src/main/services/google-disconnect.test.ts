import Database from 'better-sqlite3'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { fakeSecretBox } from '../google/fake-secret-box'
import { DRIVE_FILE_SCOPE, parseGoogleConfig } from '../google/google-config'
import { GOOGLE_REVOKE_ENDPOINT, revokeToken } from '../google/oauth-flow'
import { GoogleTokenStore } from '../google/token-store'
import { createIpcHandler } from '../ipc/handler'
import { GoogleAuthService } from './google-auth-service'

/** S5-A4.4: bağlantıyı kesme (Google'da iptal + yerel kaydın silinmesi). */

const ENABLED = parseGoogleConfig(
  '1234567890-abcdefghij.apps.googleusercontent.com',
  'GOCSPX-ornekDeger_123'
)
type FetchFn = (url: string, init: RequestInit) => Promise<Response>

let db: Database.Database
let session: SessionStore
let dir: string
let file: string
let store: GoogleTokenStore

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  dir = mkdtempSync(join(tmpdir(), 'mht-google-disconnect-'))
  file = join(dir, 'google-token.bin')
  store = new GoogleTokenStore(file, fakeSecretBox())
  await store.save({
    version: 1,
    refreshToken: 'YENILEME',
    scopes: [DRIVE_FILE_SCOPE],
    connectedAt: '2026-11-30T10:00:00.000Z'
  })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(fetchImpl: FetchFn): GoogleAuthService {
  return new GoogleAuthService(db, session, ENABLED, {
    openExternal: () => Promise.resolve(),
    fetchImpl,
    store
  })
}

const audit = () => db.prepare('SELECT action, details FROM AuditLog').all()

describe('GoogleAuthService.disconnect', () => {
  it('izni Google’da iptal eder, yerel kaydı siler, denetim kaydı yazar', async () => {
    const fetchImpl = vi.fn<FetchFn>(() => Promise.resolve(new Response(null, { status: 200 })))
    const s = service(fetchImpl)
    expect(await s.disconnect()).toEqual({ state: 'disconnected', revokedAtGoogle: true })

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(GOOGLE_REVOKE_ENDPOINT)
    expect(new URLSearchParams(fetchImpl.mock.calls[0]?.[1].body as string).get('token')).toBe(
      'YENILEME'
    )
    expect(existsSync(file)).toBe(false)
    expect((await s.getStatus()).state).toBe('disconnected')
    expect(audit()).toEqual([
      {
        action: AUDIT_ACTIONS.GOOGLE_DISCONNECT,
        details: JSON.stringify({ googleda_iptal: true })
      }
    ])
    expect(JSON.stringify(audit())).not.toContain('YENILEME')
  })

  it('internet yoksa yerel kayıt yine silinir; Google’da iptal edilemediği bildirilir', async () => {
    const s = service(vi.fn<FetchFn>(() => Promise.reject(new Error('ENOTFOUND'))))
    expect(await s.disconnect()).toEqual({ state: 'disconnected', revokedAtGoogle: false })
    expect(existsSync(file)).toBe(false)
    expect((await s.getStatus()).state).toBe('disconnected')
  })

  it('"yeniden bağlan" durumundan da çıkarır; Google’a istek gitmez', async () => {
    writeFileSync(file, 'okunamayan kayıt')
    const fetchImpl = vi.fn<FetchFn>()
    const s = service(fetchImpl)
    expect((await s.getStatus()).state).toBe('reconnect-required')
    expect(await s.disconnect()).toEqual({ state: 'disconnected', revokedAtGoogle: false })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect((await s.getStatus()).state).toBe('disconnected')
    expect(audit()).toHaveLength(1)
  })

  it('zaten bağlı değilse denetim kaydı yazmaz', async () => {
    store.clear()
    const s = service(vi.fn<FetchFn>())
    expect(await s.disconnect()).toEqual({ state: 'disconnected', revokedAtGoogle: false })
    expect(audit()).toEqual([])
  })

  it('bağlantı kesildikten sonra erişim belirteci verilmez', async () => {
    const s = service(vi.fn<FetchFn>(() => Promise.resolve(new Response(null, { status: 200 }))))
    await s.disconnect()
    await expect(s.getAccessToken()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED
    })
  })

  it('oturum yoksa reddedilir; IPC istek yükü kabul etmez', async () => {
    const s = service(vi.fn<FetchFn>())
    const handler = createIpcHandler('google:disconnect', () => s.disconnect())
    expect(await handler({ hepsi: true })).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    session.end()
    expect(await handler(undefined)).toMatchObject({ ok: false, code: AppErrorCode.UNAUTHORIZED })
    expect(existsSync(file)).toBe(true)
  })
})

describe('revokeToken', () => {
  it('200 ve 400 (zaten geçersiz) başarılı sayılır; diğerleri ve ağ hatası false', async () => {
    const reply = (status: number) =>
      vi.fn<FetchFn>(() => Promise.resolve(new Response(null, { status })))
    expect(await revokeToken('t', reply(200))).toBe(true)
    expect(await revokeToken('t', reply(400))).toBe(true)
    expect(await revokeToken('t', reply(503))).toBe(false)
    expect(
      await revokeToken(
        't',
        vi.fn<FetchFn>(() => Promise.reject(new Error('x')))
      )
    ).toBe(false)
  })
})
