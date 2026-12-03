import { describe, expect, it, vi } from 'vitest'
import {
  CONNECT_ERROR,
  DISCONNECT_ERROR,
  GOOGLE_STATUS_ERROR,
  type GoogleStatus,
  describeGoogle,
  loadGoogleStatus,
  runCancelConnect,
  runConnect,
  runDisconnect
} from './google-model'

const fmt = (iso: string): string => `T(${iso})`
const status = (state: GoogleStatus['state'], connectedAt: string | null = null): GoogleStatus => ({
  state,
  connectedAt,
  mailAllowed: false
})

describe('describeGoogle', () => {
  it.each([
    ['disabled', 'info', 'Google bağlantısı bu kurulumda kapalı', []],
    ['unavailable', 'warning', 'Bu bilgisayarda güvenli saklama kullanılamıyor', []],
    ['disconnected', 'info', 'Google Drive bağlı değil', ['connect']],
    ['reconnect-required', 'error', 'Google bağlantısının yenilenmesi gerekiyor', ['reconnect']]
  ] as const)('%s → %s, "%s"', (state, tone, title, actions) => {
    const summary = describeGoogle(status(state), fmt)
    expect(summary).toMatchObject({ tone, title, actions })
    expect(summary.detail.length).toBeGreaterThan(10)
  })

  it('bağlıyken bağlantı tarihi ve "bağlantıyı kes"', () => {
    expect(describeGoogle(status('connected', '2026-11-30T10:00:00.000Z'), fmt)).toEqual({
      tone: 'success',
      title: 'Google Drive bağlı',
      detail: 'Bağlantı tarihi: T(2026-11-30T10:00:00.000Z)',
      actions: ['disconnect']
    })
  })
})

describe('çağrılar', () => {
  it('durum: hazır, hata, istisna', async () => {
    expect(
      await loadGoogleStatus({
        getStatus: () => Promise.resolve({ ok: true, data: status('connected', 'x') })
      })
    ).toEqual({ status: 'ready', data: status('connected', 'x') })
    expect(
      await loadGoogleStatus({
        getStatus: () => Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum yok' })
      })
    ).toEqual({ status: 'error', message: 'Oturum yok' })
    expect(await loadGoogleStatus({ getStatus: () => Promise.reject(new Error('x')) })).toEqual({
      status: 'error',
      message: GOOGLE_STATUS_ERROR
    })
  })

  it('bağlan: başarı bildirimi, sunucu mesajı, istisna', async () => {
    expect(
      await runConnect({
        connect: () =>
          Promise.resolve({ ok: true, data: { status: 'connected', hasRefreshToken: true } })
      })
    ).toEqual({ ok: true, notice: 'Google Drive bağlandı' })
    expect(
      await runConnect({
        connect: () =>
          Promise.resolve({ ok: false, code: 'GOOGLE_AUTH_FAILED', message: 'Zaman aşımı' })
      })
    ).toEqual({ ok: false, message: 'Zaman aşımı' })
    expect(await runConnect({ connect: () => Promise.reject(new Error('x')) })).toEqual({
      ok: false,
      message: CONNECT_ERROR
    })
  })

  it('kes: Google’da iptal edildiyse kısa, edilemediyse ne yapılacağını söyleyen bildirim', async () => {
    const ok = (revokedAtGoogle: boolean) => ({
      disconnect: () =>
        Promise.resolve({
          ok: true as const,
          data: { state: 'disconnected' as const, revokedAtGoogle }
        })
    })
    expect(await runDisconnect(ok(true))).toEqual({ ok: true, notice: 'Google bağlantısı kesildi' })
    const offline = await runDisconnect(ok(false))
    expect(offline.ok && offline.notice).toMatch(/Google hesabı ayarlarından/)
    expect(await runDisconnect({ disconnect: () => Promise.reject(new Error('x')) })).toEqual({
      ok: false,
      message: DISCONNECT_ERROR
    })
  })

  it('vazgeç hatası yutulur', async () => {
    const cancelConnect = vi.fn(() => Promise.reject(new Error('x')))
    await expect(runCancelConnect({ cancelConnect })).resolves.toBeUndefined()
  })
})
