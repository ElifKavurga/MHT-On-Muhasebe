import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { ResetPasswordForm } from '@shared/schemas/account'
import type { IpcResult } from '@shared/types/ipc'

export const PASSWORD_RESET_MESSAGE =
  'Parola sıfırlandı. Yeni parolanızla giriş yapın; kullanılan kurtarma kodu geçersiz oldu, girişten sonra Ayarlar > Güvenlik bölümünden yenisini üretin.'
export const RESET_GENERIC_ERROR = 'Parola sıfırlanamadı. Yeniden deneyin.'

export type ResetFieldName = 'recoveryCode' | 'newPassword' | 'newPasswordConfirm'

export type ResetResult =
  | { ok: true }
  | { ok: false; message: string; fieldErrors: Partial<Record<ResetFieldName, string>> }

interface ResetApi {
  resetPasswordWithRecoveryCode: (
    request: IpcRequest<'auth:reset-password-with-recovery-code'>
  ) => Promise<IpcResult<IpcResponse<'auth:reset-password-with-recovery-code'>>>
}

const FIELDS: readonly ResetFieldName[] = ['recoveryCode', 'newPassword', 'newPasswordConfirm']

/** Kurtarma koduyla sıfırlar; tekrar alanı sunucuya gönderilmez. */
export async function submitPasswordReset(
  api: ResetApi,
  values: ResetPasswordForm
): Promise<ResetResult> {
  try {
    const result = await api.resetPasswordWithRecoveryCode({
      recoveryCode: values.recoveryCode,
      newPassword: values.newPassword
    })
    if (result.ok) return { ok: true }
    const fieldErrors: Partial<Record<ResetFieldName, string>> = {}
    for (const name of FIELDS) {
      const first = result.fieldErrors?.[name]?.[0]
      if (first) fieldErrors[name] = first
    }
    return { ok: false, message: result.message, fieldErrors }
  } catch {
    return { ok: false, message: RESET_GENERIC_ERROR, fieldErrors: {} }
  }
}
