import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import type { ChangePasswordForm } from '@shared/schemas/account'

export const PASSWORD_CHANGED_MESSAGE = 'Parola değiştirildi'
export const RECOVERY_CODE_REGENERATED_MESSAGE = 'Yeni kurtarma kodu üretildi'
export const SECURITY_GENERIC_ERROR = 'İşlem tamamlanamadı. Yeniden deneyin.'
export const RECOVERY_CODE_NOTE =
  'Mevcut kurtarma kodu güvenlik nedeniyle saklanmaz ve yeniden gösterilemez. Yeni kod üretirseniz eski kod geçersiz olur.'

export type FormFieldName = 'currentPassword' | 'newPassword' | 'newPasswordConfirm'

export type SecurityActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fieldErrors: Partial<Record<FormFieldName, string>> }

interface SecurityApi {
  changePassword: (
    request: IpcRequest<'auth:change-password'>
  ) => Promise<IpcResult<IpcResponse<'auth:change-password'>>>
  regenerateRecoveryCode: (
    request: IpcRequest<'auth:regenerate-recovery-code'>
  ) => Promise<IpcResult<IpcResponse<'auth:regenerate-recovery-code'>>>
}

const KNOWN_FIELDS: readonly FormFieldName[] = [
  'currentPassword',
  'newPassword',
  'newPasswordConfirm'
]

function toFieldErrors(
  fieldErrors: Record<string, string[]> | undefined
): Partial<Record<FormFieldName, string>> {
  const out: Partial<Record<FormFieldName, string>> = {}
  for (const name of KNOWN_FIELDS) {
    const first = fieldErrors?.[name]?.[0]
    if (first) out[name] = first
  }
  return out
}

async function run<T>(call: () => Promise<IpcResult<T>>): Promise<SecurityActionResult<T>> {
  try {
    const result = await call()
    if (result.ok) return { ok: true, data: result.data }
    return {
      ok: false,
      message: result.message,
      fieldErrors: toFieldErrors(result.fieldErrors)
    }
  } catch {
    return { ok: false, message: SECURITY_GENERIC_ERROR, fieldErrors: {} }
  }
}

/** Parola değiştirir; tekrar alanı sunucuya gönderilmez. */
export function submitPasswordChange(
  api: SecurityApi,
  values: ChangePasswordForm
): Promise<SecurityActionResult<null>> {
  return run(() =>
    api.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword
    })
  )
}

/** Yeni kurtarma kodu üretir; mevcut parola istenir. */
export function submitRecoveryCodeRegeneration(
  api: SecurityApi,
  currentPassword: string
): Promise<SecurityActionResult<IpcResponse<'auth:regenerate-recovery-code'>>> {
  return run(() => api.regenerateRecoveryCode({ currentPassword }))
}
