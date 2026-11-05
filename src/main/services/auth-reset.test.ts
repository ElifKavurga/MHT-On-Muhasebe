import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { verifySecret } from '../security/password'
import { AuthService } from './auth-service'
import { SetupService } from './setup-service'

const OLD = 'gizli123'
const NEW = 'yeniparola456'

let db: Database.Database
let session: SessionStore
let auth: AuthService
let code: string

function row(): { p: string; r: string | null } {
  return db.prepare('SELECT password_hash AS p, recovery_code_hash AS r FROM User').get() as {
    p: string
    r: string | null
  }
}

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  const users = new UserRepository(db)
  const created = await new SetupService(db, users, new SettingRepository(db), {
    bcryptCost: 4
  }).createInitialUser({ username: 'elif', password: OLD })
  code = created.recoveryCode
  session = new SessionStore()
  auth = new AuthService(db, session, users, { bcryptCost: 4 })
})

afterEach(() => {
  db.close()
})

async function thrown(fn: () => Promise<unknown>): Promise<AppError> {
  try {
    await fn()
  } catch (err) {
    if (err instanceof AppError) return err
    throw err
  }
  throw new Error('Hata beklenirdi')
}

describe('resetPasswordWithRecoveryCode', () => {
  it('doğru kodla parolayı değiştirir; yeni parolayla giriş yapılır, eskisiyle yapılmaz', async () => {
    expect(await auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: NEW })).toBe(
      null
    )
    expect(await verifySecret(NEW, row().p)).toBe(true)
    await expect(auth.login({ username: 'elif', password: OLD })).rejects.toBeInstanceOf(AppError)
    await expect(auth.login({ username: 'elif', password: NEW })).resolves.toMatchObject({
      username: 'elif'
    })
  })

  it('kod küçük harf, tiresiz ve boşluklu girilse de kabul edilir', async () => {
    const loose = code.toLowerCase().replace(/-/g, ' ')
    await auth.resetPasswordWithRecoveryCode({ recoveryCode: loose, newPassword: NEW })
    expect(await verifySecret(NEW, row().p)).toBe(true)
  })

  it('kullanılan kod geçersiz kılınır; aynı kod ikinci kez çalışmaz', async () => {
    await auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: NEW })
    expect(row().r).toBeNull()
    const err = await thrown(() =>
      auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: 'baska-parola1' })
    )
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(await verifySecret(NEW, row().p)).toBe(true)
  })

  it('yanlış kodda Türkçe alan hatası verir, hiçbir şey değişmez', async () => {
    const before = row()
    const err = await thrown(() =>
      auth.resetPasswordWithRecoveryCode({
        recoveryCode: 'MHT-2222-2222-2222',
        newPassword: NEW
      })
    )
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors?.recoveryCode?.[0]).toContain('Kurtarma kodu hatalı')
    expect(row()).toEqual(before)
  })

  it('kod iptal edilmişken (NULL) de aynı hatayı verir', async () => {
    db.prepare('UPDATE User SET recovery_code_hash = NULL').run()
    const err = await thrown(() =>
      auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: NEW })
    )
    expect(err.fieldErrors?.recoveryCode).toBeDefined()
  })

  it('açık oturumu kapatır', async () => {
    await auth.login({ username: 'elif', password: OLD })
    await auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: NEW })
    expect(session.current()).toBeNull()
  })

  it('sıfırlamadan sonra Güvenlik sekmesinden yeni kod üretilebilir', async () => {
    await auth.resetPasswordWithRecoveryCode({ recoveryCode: code, newPassword: NEW })
    await auth.login({ username: 'elif', password: NEW })
    const next = await auth.regenerateRecoveryCode({ currentPassword: NEW })
    expect(next.recoveryCode).not.toBe(code)
    expect(row().r).not.toBeNull()
  })
})

describe('IPC kanalı', () => {
  const reset = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('auth:reset-password-with-recovery-code', (r) =>
      auth.resetPasswordWithRecoveryCode(r)
    )

  it('kanal sözleşmede tanımlıdır ve oturum gerektirmez', async () => {
    expect(ipcContract).toHaveProperty('auth:reset-password-with-recovery-code')
    expect(session.current()).toBeNull()
    expect(await reset()({ recoveryCode: code, newPassword: NEW })).toEqual({
      ok: true,
      data: null
    })
  })

  it('biçimi bozuk kod ve kısa parola Türkçe alan hatası verir', async () => {
    const result = await reset()({ recoveryCode: 'abc', newPassword: '123' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    const errors = (result as { fieldErrors: Record<string, string[]> }).fieldErrors
    expect(errors.recoveryCode?.[0]).toBe('Kurtarma kodu MHT-XXXX-XXXX-XXXX biçiminde olmalı')
    expect(errors.newPassword?.[0]).toBe('Parola en az 6 karakter olmalı')
  })

  it('tekrar alanı sunucu şemasında kabul edilmez', async () => {
    expect(
      await reset()({ recoveryCode: code, newPassword: NEW, newPasswordConfirm: NEW })
    ).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('yanlış kod VALIDATION_ERROR ve alan hatası iletir', async () => {
    expect(await reset()({ recoveryCode: 'MHT-2222-2222-2222', newPassword: NEW })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { recoveryCode: [expect.stringContaining('Kurtarma kodu hatalı') as string] }
    })
  })
})
