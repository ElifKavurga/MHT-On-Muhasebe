import { describe, expect, it, vi } from 'vitest'
import { changePasswordFormSchema } from '@shared/schemas/account'
import {
  PASSWORD_CHANGED_MESSAGE,
  RECOVERY_CODE_NOTE,
  SECURITY_GENERIC_ERROR,
  submitPasswordChange,
  submitRecoveryCodeRegeneration
} from './security-model'
import { SETTINGS_TABS, isSettingsTabKey } from './settings-model'

const valid = {
  currentPassword: 'gizli123',
  newPassword: 'yeniparola456',
  newPasswordConfirm: 'yeniparola456'
}

function firstError(input: unknown, path: string): string | undefined {
  const result = changePasswordFormSchema.safeParse(input)
  if (result.success) return undefined
  return result.error.issues.find((i) => i.path.join('.') === path)?.message
}

describe('Güvenlik sekmesi', () => {
  it('sekme listesinde Güvenlik vardır ve tanınır', () => {
    expect(SETTINGS_TABS.map((t) => t.label)).toContain('Güvenlik')
    expect(isSettingsTabKey('security')).toBe(true)
    expect(isSettingsTabKey('baska')).toBe(false)
  })

  it('metinler Türkçe, süssüzdür', () => {
    expect(PASSWORD_CHANGED_MESSAGE).toBe('Parola değiştirildi')
    expect(RECOVERY_CODE_NOTE).toContain('saklanmaz')
  })
})

describe('changePasswordFormSchema', () => {
  it('geçerli girdiyi kabul eder', () => {
    expect(changePasswordFormSchema.safeParse(valid).success).toBe(true)
  })

  it('mevcut parola zorunludur', () => {
    expect(firstError({ ...valid, currentPassword: '' }, 'currentPassword')).toBe(
      'Mevcut parolayı girin'
    )
  })

  it('yeni parola en az 6 karakter olmalı', () => {
    expect(
      firstError({ ...valid, newPassword: '12345', newPasswordConfirm: '12345' }, 'newPassword')
    ).toBe('Parola en az 6 karakter olmalı')
  })

  it('tekrar eşleşmezse tekrar alanında hata verir', () => {
    expect(firstError({ ...valid, newPasswordConfirm: 'baska-parola' }, 'newPasswordConfirm')).toBe(
      'Parola tekrarı yeni parolayla aynı olmalı'
    )
  })

  it('yeni parola mevcutla aynı olamaz', () => {
    expect(
      firstError(
        { currentPassword: 'gizli123', newPassword: 'gizli123', newPasswordConfirm: 'gizli123' },
        'newPassword'
      )
    ).toBe('Yeni parola mevcut parolayla aynı olmamalı')
  })
})

describe('submitPasswordChange', () => {
  const api = (changePassword: unknown, regenerateRecoveryCode: unknown = vi.fn()) =>
    ({ changePassword, regenerateRecoveryCode }) as Parameters<typeof submitPasswordChange>[0]

  it('tekrar alanını göndermeden istek yapar ve başarıyı döner', async () => {
    const changePassword = vi.fn().mockResolvedValue({ ok: true, data: null })
    expect(await submitPasswordChange(api(changePassword), valid)).toEqual({ ok: true, data: null })
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'gizli123',
      newPassword: 'yeniparola456'
    })
  })

  it('yanlış mevcut parolada alan hatasını eşler', async () => {
    const changePassword = vi.fn().mockResolvedValue({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Mevcut parola hatalı.',
      fieldErrors: { currentPassword: ['Mevcut parola hatalı.'] }
    })
    expect(await submitPasswordChange(api(changePassword), valid)).toEqual({
      ok: false,
      message: 'Mevcut parola hatalı.',
      fieldErrors: { currentPassword: 'Mevcut parola hatalı.' }
    })
  })

  it('istisnada genel hata verir', async () => {
    const changePassword = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await submitPasswordChange(api(changePassword), valid)).toEqual({
      ok: false,
      message: SECURITY_GENERIC_ERROR,
      fieldErrors: {}
    })
  })
})

describe('submitRecoveryCodeRegeneration', () => {
  const api = (regenerateRecoveryCode: unknown) =>
    ({
      changePassword: vi.fn(),
      regenerateRecoveryCode
    }) as Parameters<typeof submitRecoveryCodeRegeneration>[0]

  it('mevcut parolayla istek yapar ve yeni kodu döner', async () => {
    const regen = vi.fn().mockResolvedValue({ ok: true, data: { recoveryCode: 'ABCD-EFGH' } })
    expect(await submitRecoveryCodeRegeneration(api(regen), 'gizli123')).toEqual({
      ok: true,
      data: { recoveryCode: 'ABCD-EFGH' }
    })
    expect(regen).toHaveBeenCalledWith({ currentPassword: 'gizli123' })
  })

  it('yanlış parolada alan hatası döner', async () => {
    const regen = vi.fn().mockResolvedValue({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Mevcut parola hatalı.',
      fieldErrors: { currentPassword: ['Mevcut parola hatalı.'] }
    })
    const result = await submitRecoveryCodeRegeneration(api(regen), 'x')
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { currentPassword: 'Mevcut parola hatalı.' }
    })
  })
})
