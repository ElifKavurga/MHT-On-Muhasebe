import type { z } from 'zod'
import { AppErrorCode } from '@shared/constants/error-codes'
import { type IpcChannel, type IpcResponse, ipcContract } from '@shared/ipc/contract'
import type { FieldErrors, IpcFailure, IpcResult } from '@shared/types/ipc'
import { AppError } from '../errors/app-error'
import { DISK_FULL_MESSAGE, isDiskFullError } from '../errors/disk-full'
import { type Logger, noopLogger } from '../logging/file-logger'

export type IpcHandlerFn<C extends IpcChannel> = (
  request: z.output<(typeof ipcContract)[C]['request']>
) => IpcResponse<C> | Promise<IpcResponse<C>>

function toFieldErrors(issues: z.core.$ZodIssue[]): FieldErrors {
  const fieldErrors: FieldErrors = {}
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_'
    ;(fieldErrors[key] ??= []).push(issue.message)
  }
  return fieldErrors
}

function failure(code: AppErrorCode, message: string, fieldErrors?: FieldErrors): IpcFailure {
  const hasFieldErrors = fieldErrors !== undefined && Object.keys(fieldErrors).length > 0
  return hasFieldErrors ? { ok: false, code, message, fieldErrors } : { ok: false, code, message }
}

/**
 * İstek yükünü kanalın Zod şemasıyla doğrular, geçerliyse işleyiciyi çalıştırır.
 * `AppError` kodu, mesajı ve alan hatalarıyla iletilir; diğer hatalar ayrıntı
 * sızdırılmadan INTERNAL_ERROR'a çevrilir; disk doluysa mesaj bunu ve ne yapılacağını söyler.
 */
export function createIpcHandler<C extends IpcChannel>(
  channel: C,
  handler: IpcHandlerFn<C>,
  log: Logger = noopLogger
): (payload: unknown) => Promise<IpcResult<IpcResponse<C>>> {
  const contract = ipcContract[channel]
  return async (payload) => {
    const parsed = contract.request.safeParse(payload)
    if (!parsed.success) {
      return failure(
        AppErrorCode.VALIDATION_ERROR,
        'İstek geçersiz. Alanları kontrol edip tekrar deneyin.',
        toFieldErrors(parsed.error.issues)
      )
    }
    try {
      const data = await handler(parsed.data as z.output<(typeof contract)['request']>)
      return { ok: true, data }
    } catch (err) {
      if (err instanceof AppError) return failure(err.code, err.message, err.fieldErrors)
      // Hata mesajı kişisel/finansal veri içerebilir; yanıta yazılmaz, günlüğe yalnızca tür ve kod gider.
      log.error(`İşleyici hatası: ${channel}`, {
        code: AppErrorCode.INTERNAL_ERROR,
        error: err
      })
      return failure(
        AppErrorCode.INTERNAL_ERROR,
        isDiskFullError(err) ? DISK_FULL_MESSAGE : 'İşlem tamamlanamadı. Tekrar deneyin.'
      )
    }
  }
}
