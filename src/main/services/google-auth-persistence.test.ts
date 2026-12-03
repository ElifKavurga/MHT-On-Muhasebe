import Database from 'better-sqlite3'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { fakeSecretBox } from '../google/fake-secret-box'
import { DRIVE_FILE_SCOPE, parseGoogleConfig } from '../google/google-config'
import { GoogleTokenStore } from '../google/token-store'
import {
  GOOGLE_DISABLED_MESSAGE,
  GOOGLE_NOT_CONNECTED_MESSAGE,
  GOOGLE_RECONNECT_MESSAGE,
  GOOGLE_STORAGE_UNAVAILABLE_MESSAGE,
  GoogleAuthService
} from './google-auth-service'

/** S5-A4.3: yenileme belirtecinin şifreli saklanması, yeniden açılış ve yenileme. */

const CLIENT_ID = '1234567890-abcdefghij.apps.googleusercontent.com'
const CLIENT_SECRET = 'GOCSPX-ornekDeger_123'
const ENABLED = parseGoogleConfig(CLIENT_ID, CLIENT_SECRET)

type FetchFn = (url: string, init: RequestInit) => Promise<Response>

let db: Database.Database
let session: SessionStore
let dir: string
let file: string
let store: GoogleTokenStore
let clock: number

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  dir = mkdtempSync(join(tmpdir(), 'mht-google-persist-'))
  file = join(dir, 'google-token.bin')
  store = new GoogleTokenStore(file, fakeSecretBox())
  clock = Date.UTC(2026, 10, 30, 10, 0)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Tarayıcı yerine: Google'ın yerel sunucuya yönlendirmesini yapar. */
function browserThatApproves() {
  return vi.fn(async (url: string) => {
    const auth = new URL(url)
    const redirect = new URL(auth.searchParams.get('redirect_uri') as string)
    redirect.search = new URLSearchParams({
      state: auth.searchParams.get('state') as string,
      code: 'YETKI_KODU'
    }).toString()
    await fetch(redirect)
  })
}

/** Belirteç uç noktası: ilk girişte ILK_ERISIM + YENILEME; yenileme isteğinde `onRefresh` yanıtı. */
function tokenEndpoint(onRefresh: () => Response) {
  return vi.fn<FetchFn>((_url, init) => {
    const body = new URLSearchParams(init.body as string)
    if (body.get('grant_type') === 'refresh_token') return Promise.resolve(onRefresh())
    return Promise.resolve(
      Response.json({
        access_token: 'ILK_ERISIM',
        refresh_token: 'YENILEME',
        expires_in: 3600,
        scope: DRIVE_FILE_SCOPE
      })
    )
  })
}

const refreshed =
  (token = 'YENI_ERISIM') =>
  (): Response =>
    Response.json({ access_token: token, expires_in: 3600, scope: DRIVE_FILE_SCOPE })

function service(fetchImpl: FetchFn, openExternal = browserThatApproves()): GoogleAuthService {
  return new GoogleAuthService(db, session, ENABLED, {
    openExternal,
    fetchImpl,
    timeoutMs: 5000,
    store,
    now: () => clock
  })
}

async function ready(s: GoogleAuthService): Promise<GoogleAuthService> {
  await s.whenReady()
  return s
}

describe('kalıcı bağlantı', () => {
  it('bağlanınca yenileme belirteci şifreli kaydedilir; dosyada açık metin belirteç yok', async () => {
    const s = service(tokenEndpoint(refreshed()))
    await s.connect()
    expect(existsSync(file)).toBe(true)
    const raw = readFileSync(file).toString()
    expect(raw).not.toContain('YENILEME')
    expect(raw).not.toContain('ILK_ERISIM')
    expect(await s.getStatus()).toEqual({
      state: 'connected',
      connectedAt: new Date(clock).toISOString(),
      mailAllowed: false
    })
  })

  it('uygulama yeniden açılınca tekrar giriş istemez: yeni servis kayıttan bağlı başlar ve yeniler', async () => {
    await service(tokenEndpoint(refreshed())).connect()

    const reopenedBrowser = browserThatApproves()
    const reopened = await ready(service(tokenEndpoint(refreshed('YENI_ERISIM')), reopenedBrowser))
    expect(reopened.getState()).toBe('connected')
    expect(await reopened.getAccessToken()).toBe('YENI_ERISIM')
    expect(reopenedBrowser).not.toHaveBeenCalled()
  })

  it('okunamayan kayıt (başka bilgisayardan kopya, bozulma) "yeniden bağlan" durumu verir', async () => {
    writeFileSync(file, 'bozuk')
    const s = await ready(service(tokenEndpoint(refreshed())))
    expect(s.getState()).toBe('reconnect-required')
    expect(existsSync(file)).toBe(false)
  })

  it('güvenli saklama yoksa bağlanmaz, tarayıcı açılmaz; durum "unavailable"', async () => {
    const open = browserThatApproves()
    const s = await ready(
      new GoogleAuthService(db, session, ENABLED, {
        openExternal: open,
        store: new GoogleTokenStore(file, fakeSecretBox(false))
      })
    )
    expect(s.getState()).toBe('unavailable')
    await expect(s.connect()).rejects.toMatchObject({ message: GOOGLE_STORAGE_UNAVAILABLE_MESSAGE })
    expect(open).not.toHaveBeenCalled()
  })

  it('Google yenileme belirteci vermezse bağlantı kurulmaz ve kaydedilmez', async () => {
    const noRefresh = vi.fn<FetchFn>(() =>
      Promise.resolve(
        Response.json({ access_token: 'A', expires_in: 3600, scope: DRIVE_FILE_SCOPE })
      )
    )
    const s = service(noRefresh)
    await expect(s.connect()).rejects.toMatchObject({ code: AppErrorCode.GOOGLE_AUTH_FAILED })
    expect(s.getState()).toBe('disconnected')
    expect(existsSync(file)).toBe(false)
  })
})

describe('erişim belirteci ve yenileme', () => {
  it('süresi dolana kadar önbellekten verilir; dolmak üzereyken istemci sırrıyla yenilenir', async () => {
    const fetchImpl = tokenEndpoint(refreshed('YENI_ERISIM'))
    const s = service(fetchImpl)
    await s.connect()
    expect(await s.getAccessToken()).toBe('ILK_ERISIM')
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    clock += 3600 * 1000 - 30 * 1000 // süresi dolmasına 30 sn kala
    expect(await s.getAccessToken()).toBe('YENI_ERISIM')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const body = new URLSearchParams(fetchImpl.mock.calls[1]?.[1].body as string)
    expect(Object.fromEntries(body)).toEqual({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: 'YENILEME',
      grant_type: 'refresh_token'
    })
  })

  it('aynı anda gelen çağrılar tek yenileme isteği gönderir', async () => {
    await store.save({
      version: 1,
      refreshToken: 'YENILEME',
      scopes: [DRIVE_FILE_SCOPE],
      connectedAt: 'x'
    })
    let resolve!: (r: Response) => void
    const fetchImpl = vi.fn<FetchFn>(
      () =>
        new Promise<Response>((r) => {
          resolve = r
        })
    )
    const s = await ready(service(fetchImpl))
    const a = s.getAccessToken()
    const b = s.getAccessToken()
    await vi.waitFor(() => {
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    })
    resolve(Response.json({ access_token: 'TEK', expires_in: 3600 }))
    expect(await Promise.all([a, b])).toEqual(['TEK', 'TEK'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('Google yeni yenileme belirteci verirse eskisinin yerine saklanır', async () => {
    const s = service(
      tokenEndpoint(() =>
        Response.json({ access_token: 'B', refresh_token: 'YENI_YENILEME', expires_in: 3600 })
      )
    )
    await s.connect()
    clock += 2 * 3600 * 1000
    await s.getAccessToken()
    expect(await store.load()).toMatchObject({ refreshToken: 'YENI_YENILEME' })
  })

  it('Google izni geri aldıysa (invalid_grant) kayıt silinir, durum "yeniden bağlan" olur', async () => {
    const s = service(
      tokenEndpoint(() => Response.json({ error: 'invalid_grant' }, { status: 400 }))
    )
    await s.connect()
    clock += 2 * 3600 * 1000
    await expect(s.getAccessToken()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED,
      message: GOOGLE_RECONNECT_MESSAGE
    })
    expect(existsSync(file)).toBe(false)
    expect(s.getState()).toBe('reconnect-required')
    await expect(s.getAccessToken()).rejects.toMatchObject({ message: GOOGLE_RECONNECT_MESSAGE })
  })

  it('internet yoksa kayıt korunur, bağlantı düşmez; ne yapılacağı söylenir', async () => {
    await service(tokenEndpoint(refreshed())).connect()
    clock += 2 * 3600 * 1000
    const offline = await ready(
      service(vi.fn<FetchFn>(() => Promise.reject(new Error('ENOTFOUND'))))
    )
    await expect(offline.getAccessToken()).rejects.toMatchObject({
      message: expect.stringMatching(/İnternet bağlantısını/) as unknown
    })
    expect(offline.getState()).toBe('connected')
    expect(existsSync(file)).toBe(true)
  })

  it('bağlı değilken "bağlı değil", kimlik/sır yoksa "kapalı" der', async () => {
    await expect(service(tokenEndpoint(refreshed())).getAccessToken()).rejects.toMatchObject({
      message: GOOGLE_NOT_CONNECTED_MESSAGE
    })
    const disabled = await ready(
      new GoogleAuthService(db, session, parseGoogleConfig(undefined, undefined), {
        openExternal: browserThatApproves(),
        store
      })
    )
    expect(disabled.getState()).toBe('disabled')
    await expect(disabled.getAccessToken()).rejects.toMatchObject({
      message: GOOGLE_DISABLED_MESSAGE
    })
  })

  it('durum sorgusu oturum ister', async () => {
    session.end()
    await expect(service(tokenEndpoint(refreshed())).getStatus()).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
  })
})
