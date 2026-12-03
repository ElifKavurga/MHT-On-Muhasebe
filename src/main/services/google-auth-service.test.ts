import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import {
  DRIVE_FILE_SCOPE,
  GMAIL_SEND_SCOPE,
  type GoogleConfig,
  parseGoogleConfig
} from '../google/google-config'
import { fakeSecretBox } from '../google/fake-secret-box'
import { GoogleTokenStore } from '../google/token-store'
import { createIpcHandler } from '../ipc/handler'
import {
  GOOGLE_BUSY_MESSAGE,
  GMAIL_NEEDS_CONNECTION_MESSAGE,
  GMAIL_NOT_GRANTED_MESSAGE,
  GOOGLE_DISABLED_MESSAGE,
  GoogleAuthService
} from './google-auth-service'

const CLIENT_ID = '1234567890-abcdefghij.apps.googleusercontent.com'
const CLIENT_SECRET = 'GOCSPX-ornekDeger_123'
const ENABLED = parseGoogleConfig(CLIENT_ID, CLIENT_SECRET)

let db: Database.Database
let session: SessionStore
let dir: string
let store: GoogleTokenStore

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  dir = mkdtempSync(join(tmpdir(), 'mht-google-auth-'))
  store = new GoogleTokenStore(join(dir, 'google-token.bin'), fakeSecretBox())
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Tarayıcı yerine: açılan adresi okuyup yerel sunucuya Google'ın yönlendirmesini yapar. */
function browserThatApproves(extra: Record<string, string> = {}) {
  return vi.fn(async (url: string) => {
    const auth = new URL(url)
    const redirect = new URL(auth.searchParams.get('redirect_uri') as string)
    redirect.search = new URLSearchParams({
      state: auth.searchParams.get('state') as string,
      code: 'YETKI_KODU',
      ...extra
    }).toString()
    await fetch(redirect)
  })
}

function tokenEndpoint(scope = DRIVE_FILE_SCOPE, refresh: string | undefined = 'YENILEME') {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(
      Response.json({ access_token: 'ERISIM', refresh_token: refresh, expires_in: 3600, scope })
    )
  )
}

function service(
  config: GoogleConfig = ENABLED,
  openExternal = browserThatApproves(),
  fetchImpl = tokenEndpoint(),
  timeoutMs = 5000
) {
  return new GoogleAuthService(db, session, config, { openExternal, fetchImpl, timeoutMs, store })
}

const audit = () => db.prepare('SELECT action, details FROM AuditLog').all()

describe('GoogleAuthService.connect', () => {
  it('bağlanınca onConnected çağrılır (Drive kuyruğu); hata bağlantıyı bozmaz', async () => {
    session.start(1, 'elif')
    const onConnected = vi.fn(() => {
      throw new Error('kuyruk hatası')
    })
    const s = new GoogleAuthService(db, session, ENABLED, {
      openExternal: browserThatApproves(),
      fetchImpl: tokenEndpoint(),
      timeoutMs: 5000,
      store,
      onConnected
    })
    expect(await s.connect()).toEqual({ status: 'connected', hasRefreshToken: true })
    expect(onConnected).toHaveBeenCalledTimes(1)
  })

  it('oturum yoksa reddedilir, tarayıcı açılmaz', async () => {
    const open = browserThatApproves()
    await expect(service(ENABLED, open).connect()).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(open).not.toHaveBeenCalled()
  })

  it('istemci kimliği yoksa "bu kurulumda kapalı" der', async () => {
    session.start(1, 'elif')
    await expect(service(parseGoogleConfig(undefined, undefined)).connect()).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: GOOGLE_DISABLED_MESSAGE
    })
  })

  it('tarayıcıda onaylanınca kodu PKCE ve istemci sırrıyla belirtece çevirir, bağlanır, denetim kaydı yazar', async () => {
    session.start(1, 'elif')
    const open = browserThatApproves()
    const token = tokenEndpoint()
    const s = service(ENABLED, open, token)

    expect(await s.connect()).toEqual({ status: 'connected', hasRefreshToken: true })
    expect(s.getState()).toBe('connected')

    const authUrl = new URL(open.mock.calls[0]?.[0] as string)
    expect(authUrl.searchParams.get('client_id')).toBe(CLIENT_ID)
    expect(authUrl.searchParams.get('scope')).toBe(DRIVE_FILE_SCOPE)
    const body = new URLSearchParams(token.mock.calls[0]?.[1].body as string)
    expect(body.get('code')).toBe('YETKI_KODU')
    expect(body.get('redirect_uri')).toBe(authUrl.searchParams.get('redirect_uri'))
    expect(body.get('client_secret')).toBe(CLIENT_SECRET)
    expect(authUrl.searchParams.has('client_secret')).toBe(false)

    expect(audit()).toEqual([
      {
        action: AUDIT_ACTIONS.GOOGLE_CONNECT,
        details: JSON.stringify({ kapsam: 'drive.file' })
      }
    ])
    // Belirteç veya kod denetim kaydına yazılmaz.
    expect(JSON.stringify(audit())).not.toMatch(/ERISIM|YENILEME|YETKI_KODU|GOCSPX/)
  })

  it('kullanıcı Drive iznini işaretlemezse bağlanmaz', async () => {
    session.start(1, 'elif')
    const s = service(ENABLED, browserThatApproves(), tokenEndpoint('openid'))
    await expect(s.connect()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED,
      message: expect.stringMatching(/Drive izni verilmedi/) as unknown
    })
    expect(s.getState()).toBe('disconnected')
    expect(audit()).toEqual([])
  })

  it('izin reddedilirse anlaşılır hata', async () => {
    session.start(1, 'elif')
    const deny = vi.fn(async (url: string) => {
      const auth = new URL(url)
      const redirect = new URL(auth.searchParams.get('redirect_uri') as string)
      redirect.search = `state=${auth.searchParams.get('state') ?? ''}&error=access_denied`
      await fetch(redirect)
    })
    await expect(service(ENABLED, deny).connect()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED,
      message: expect.stringMatching(/erişim izni verilmedi/) as unknown
    })
  })

  it('Google istemci sırrı isterse geliştiriciye bildirilmesini söyler', async () => {
    session.start(1, 'elif')
    const secretRequired = vi.fn(() =>
      Promise.resolve(
        Response.json(
          { error: 'invalid_request', error_description: 'client_secret is missing.' },
          { status: 400 }
        )
      )
    )
    await expect(
      service(ENABLED, browserThatApproves(), secretRequired).connect()
    ).rejects.toMatchObject({ message: expect.stringMatching(/istemci sırrı/) as unknown })
  })

  it('zaman aşımı; tarayıcı açılamazsa ne yapılacağını söyler', async () => {
    session.start(1, 'elif')
    const neverReturns = vi.fn(() => Promise.resolve())
    await expect(
      service(ENABLED, neverReturns, tokenEndpoint(), 50).connect()
    ).rejects.toMatchObject({ message: expect.stringMatching(/zaman aşımına/) as unknown })
    const broken = vi.fn(() => Promise.reject(new Error('no browser')))
    await expect(service(ENABLED, broken).connect()).rejects.toMatchObject({
      message: expect.stringMatching(/Tarayıcı açılamadı/) as unknown
    })
  })

  it('giriş sürerken ikinci istek reddedilir; vazgeçilince akış biter', async () => {
    session.start(1, 'elif')
    const s = service(
      ENABLED,
      vi.fn(() => Promise.resolve()),
      tokenEndpoint(),
      5000
    )
    const first = s.connect()
    await new Promise((r) => setTimeout(r, 50))
    await expect(s.connect()).rejects.toMatchObject({ message: GOOGLE_BUSY_MESSAGE })
    expect(s.cancel()).toEqual({ cancelled: true })
    await expect(first).rejects.toMatchObject({
      message: expect.stringMatching(/vazgeçildi/) as unknown
    })
    expect(s.cancel()).toEqual({ cancelled: false })
  })
})

describe('google:connect IPC', () => {
  it('istek yükü kabul etmez; oturumsuz çağrı UNAUTHORIZED', async () => {
    const s = service()
    const handler = createIpcHandler('google:connect', () => s.connect())
    expect(await handler({ clientId: 'x' })).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    expect(await handler(undefined)).toMatchObject({ ok: false, code: AppErrorCode.UNAUTHORIZED })
  })
})

describe('GoogleAuthService.enableMail (gmail.send, S9-A2.2)', () => {
  const BOTH = `${DRIVE_FILE_SCOPE} ${GMAIL_SEND_SCOPE}`
  const scopeOf = (open: ReturnType<typeof browserThatApproves>, call: number) =>
    new URL(open.mock.calls[call]?.[0] as string).searchParams.get('scope')

  it('normal bağlanmada istenmez; izin istenince iki kapsam birlikte istenir ve saklanır', async () => {
    session.start(1, 'elif')
    const open = browserThatApproves()
    const token = tokenEndpoint()
    const s = service(ENABLED, open, token)
    await s.connect()
    expect(scopeOf(open, 0)).toBe(DRIVE_FILE_SCOPE)
    expect((await s.getStatus()).mailAllowed).toBe(false)

    token.mockImplementation(tokenEndpoint(BOTH))
    expect(await s.enableMail()).toEqual({ mailAllowed: true })
    expect(scopeOf(open, 1)).toBe(BOTH)
    expect((await s.getStatus()).mailAllowed).toBe(true)
    expect(JSON.stringify(audit())).toContain('drive.file, gmail.send')

    // Yeniden bağlanınca verilmiş izin yine istenir.
    await s.connect()
    expect(scopeOf(open, 2)).toBe(BOTH)
  })

  it('kullanıcı e-posta kutusunu işaretlemezse hata verir, Drive bağlantısı sürer', async () => {
    session.start(1, 'elif')
    const s = service()
    await s.connect()
    await expect(s.enableMail()).rejects.toMatchObject({ message: GMAIL_NOT_GRANTED_MESSAGE })
    expect(await s.getStatus()).toMatchObject({ state: 'connected', mailAllowed: false })
  })

  it('Google hesabı bağlı değilken ve oturumsuzken tarayıcı açılmaz', async () => {
    const open = browserThatApproves()
    const s = service(ENABLED, open)
    await expect(s.enableMail()).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
    session.start(1, 'elif')
    await expect(s.enableMail()).rejects.toMatchObject({ message: GMAIL_NEEDS_CONNECTION_MESSAGE })
    expect(open).not.toHaveBeenCalled()
  })
})

describe('GoogleAuthService.connect: internet yok, kayıt yazılamıyor (S9-A4.3)', () => {
  it('belirteç isteği Google’a ulaşamazsa bağlanmaz, hiçbir şey saklanmaz', async () => {
    session.start(1, 'elif')
    const offline = tokenEndpoint()
    offline.mockImplementation(() => Promise.reject(new TypeError('fetch failed')))
    const s = service(ENABLED, browserThatApproves(), offline)

    await expect(s.connect()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED,
      message: expect.stringContaining('İnternet') as string
    })
    expect((await s.getStatus()).state).toBe('disconnected')
    expect(await store.load()).toBe('none')
  })

  it('bağlantı diske yazılamazsa ne yapılacağını söyler, bağlı görünmez', async () => {
    session.start(1, 'elif')
    vi.spyOn(store, 'save').mockRejectedValueOnce(
      Object.assign(new Error('dolu'), { code: 'ENOSPC' })
    )
    const s = service()
    await expect(s.connect()).rejects.toMatchObject({
      message: expect.stringContaining('bu bilgisayara kaydedilemedi') as string
    })
    expect((await s.getStatus()).state).toBe('disconnected')
    expect(audit()).toEqual([])
  })
})
