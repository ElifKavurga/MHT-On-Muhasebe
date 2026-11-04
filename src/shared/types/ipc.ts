import type { AppErrorCode } from '../constants/error-codes'

/** Alan yolu -> hata mesajları. Alana bağlanamayan hatalar `_` anahtarında toplanır. */
export type FieldErrors = Record<string, string[]>

export interface IpcSuccess<T> {
  ok: true
  data: T
}

export interface IpcFailure {
  ok: false
  code: AppErrorCode
  message: string
  /** Yalnızca alana bağlanabilen hata varsa bulunur. */
  fieldErrors?: FieldErrors
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure
