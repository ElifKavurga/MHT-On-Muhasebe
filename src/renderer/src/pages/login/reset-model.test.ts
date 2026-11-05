import { describe, expect, it, vi } from 'vitest'
import { resetPasswordFormSchema } from '@shared/schemas/account'
import { PASSWORD_RESET_MESSAGE, RESET_GENERIC_ERROR, submitPasswordReset } from './reset-model'

const valid = {
  recoveryCode: 'MHT-2345-6789-ABCD',
  newPassword: 'yeniparola456',
  newPasswordConfirm: 'yeniparola456'
}

function firstError(input: unknown, path: string): string | undefined {
  const result = resetPasswordFormSchema.safeParse(input)
  if (result.success) return undefined
  return result.error.issues.find((i) => i.path.join('.') === path)?.message
}

describe('resetPasswordFormSchema', () => {
  it('geçerli girdiyi kabul eder; küçük harf ve tiresiz kod da geçerlidir', () => {
    expect(resetPasswordFormSchema.safeParse(valid).success).toBe(true)
    expect(
      resetPasswordFormSchema.safeParse({ ...valid, recoveryCode: 'mht 2345 6789 abcd' }).success
    ).toBe(true)
    expect(
      resetPasswordFormSchema.safeParse({ ...valid, recoveryCode: '23456789ABCD' }).success
    ).toBe(true)
  })

  it('kurtarma kodu zorunludur ve biçimi denetlenir', () => {
    expect(firstError({ ...valid, recoveryCode: '' }, 'recoveryCode')).toBe('Kurtarma kodunu girin')
    expect(firstError({ ...valid, recoveryCode: 'MHT-1111-0000-OOOO' }, 'recoveryCode')).toBe(
      'Kurtarma kodu MHT-XXXX-XXXX-XXXX biçiminde olmalı'
    )
    expect(firstError({ ...valid, recoveryCode: 'MHT-2345' }, 'recoveryCode')).toBeDefined()
  })

  it('yeni parola en az 6 karakter, tekrar eşleşmeli', () => {
    expect(
      firstError({ ...valid, newPassword: '123', newPasswordConfirm: '123' }, 'newPassword')
    ).toBe('Parola en az 6 karakter olmalı')
    expect(firstError({ ...valid, newPasswordConfirm: 'baska' }, 'newPasswordConfirm')).toBe(
      'Parola tekrarı yeni parolayla aynı olmalı'
    )
  })
})

describe('submitPasswordReset', () => {
  const api = (fn: unknown) =>
    ({ resetPasswordWithRecoveryCode: fn }) as Parameters<typeof submitPasswordReset>[0]

  it('tekrar alanını göndermeden istek yapar', async () => {
    const fn = vi.fn().mockResolvedValue({ ok: true, data: null })
    expect(await submitPasswordReset(api(fn), valid)).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith({
      recoveryCode: 'MHT-2345-6789-ABCD',
      newPassword: 'yeniparola456'
    })
  })

  it('yanlış kodda alan hatasını eşler', async () => {
    const fn = vi.fn().mockResolvedValue({
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Kurtarma kodu hatalı.',
      fieldErrors: { recoveryCode: ['Kurtarma kodu hatalı. Kodu kontrol edip yeniden girin.'] }
    })
    expect(await submitPasswordReset(api(fn), valid)).toEqual({
      ok: false,
      message: 'Kurtarma kodu hatalı.',
      fieldErrors: { recoveryCode: 'Kurtarma kodu hatalı. Kodu kontrol edip yeniden girin.' }
    })
  })

  it('istisnada genel hata verir', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await submitPasswordReset(api(fn), valid)).toEqual({
      ok: false,
      message: RESET_GENERIC_ERROR,
      fieldErrors: {}
    })
  })

  it('başarı bildirimi Türkçe ve kodun geçersiz olduğunu söyler', () => {
    expect(PASSWORD_RESET_MESSAGE).toContain('Parola sıfırlandı')
    expect(PASSWORD_RESET_MESSAGE).toContain('geçersiz')
  })
})
