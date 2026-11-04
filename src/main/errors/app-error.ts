import { AppErrorCode } from '@shared/constants/error-codes'
import type { FieldErrors } from '@shared/types/ipc'

/**
 * Servis katmanının bilerek fırlattığı hata. `message` kullanıcıya gösterilir:
 * Türkçe, sade, ne yapılacağını söyleyen ve kişisel/finansal veri içermeyen bir metin olmalı.
 */
export class AppError extends Error {
  readonly code: AppErrorCode
  readonly fieldErrors: FieldErrors | undefined

  constructor(code: AppErrorCode, message: string, fieldErrors?: FieldErrors) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.fieldErrors = fieldErrors
  }

  static validation(message: string, fieldErrors: FieldErrors): AppError {
    return new AppError(AppErrorCode.VALIDATION_ERROR, message, fieldErrors)
  }

  static notFound(message: string): AppError {
    return new AppError(AppErrorCode.NOT_FOUND, message)
  }

  static unauthorized(message = 'Oturum açık değil. Giriş yapıp tekrar deneyin.'): AppError {
    return new AppError(AppErrorCode.UNAUTHORIZED, message)
  }

  static alreadyExists(message: string, fieldErrors?: FieldErrors): AppError {
    return new AppError(AppErrorCode.ALREADY_EXISTS, message, fieldErrors)
  }

  static businessRule(message: string, fieldErrors?: FieldErrors): AppError {
    return new AppError(AppErrorCode.BUSINESS_RULE, message, fieldErrors)
  }
}
