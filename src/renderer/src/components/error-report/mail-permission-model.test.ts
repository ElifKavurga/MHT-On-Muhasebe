import { describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { mailPermissionView, requestMailPermission } from './mail-permission-model'

describe('mailPermissionView', () => {
  it('yalnızca bağlı ve izinsiz hesapta izin istenir', () => {
    const view = (state: Parameters<typeof mailPermissionView>[0]['state'], mailAllowed = false) =>
      mailPermissionView({ state, connectedAt: null, mailAllowed }).kind
    expect(view('disabled')).toBe('unavailable')
    expect(view('unavailable')).toBe('unavailable')
    expect(view('disconnected')).toBe('needs-connection')
    expect(view('reconnect-required')).toBe('needs-connection')
    expect(view('connected')).toBe('can-ask')
    expect(view('connected', true)).toBe('allowed')
  })
})

describe('requestMailPermission', () => {
  it('servis ve iletişim hatasını metne çevirir', async () => {
    await expect(
      requestMailPermission({
        enableMail: () => Promise.resolve({ ok: true, data: { mailAllowed: true } })
      })
    ).resolves.toEqual({ ok: true })
    await expect(
      requestMailPermission({
        enableMail: () =>
          Promise.resolve({ ok: false, code: AppErrorCode.GOOGLE_AUTH_FAILED, message: 'Olmadı.' })
      })
    ).resolves.toEqual({ ok: false, message: 'Olmadı.' })
    await expect(
      requestMailPermission({ enableMail: () => Promise.reject(new Error('x')) })
    ).resolves.toMatchObject({ ok: false })
  })
})
