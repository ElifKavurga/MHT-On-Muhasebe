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
import { normalizeRecoveryCode } from '../security/recovery-code'
import { AuthService } from './auth-service'
import { SetupService } from './setup-service'

const OLD = 'gizli123'
const NEW = 'yeniparola456'
const NEW_CODE = 'ABCD-EFGH-JKLM-NPQR'

let db: Database.Database
let session: SessionStore
let auth: AuthService
let users: UserRepository
let oldRecoveryHash: string

function hashes(): { password: string; recovery: string } {
  const row = db.prepare('SELECT password_hash AS p, recovery_code_hash AS r FROM User').get() as {
    p: string
    r: string
  }
  return { password: row.p, recovery: row.r }
}

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  users = new UserRepository(db)
  await new SetupService(db, users, new SettingRepository(db), { bcryptCost: 4 }).createInitialUser(
    { username: 'elif', password: OLD }
  )
  oldRecoveryHash = hashes().recovery
  session = new SessionStore()
  auth = new AuthService(db, session, users, {
    bcryptCost: 4,
    generateRecoveryCode: () => NEW_CODE
  })
  await auth.login({ username: 'elif', password: OLD })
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

describe('changePassword', () => {
  it('parolayı değiştirir: yeni hash yazılır, eski parola artık girişe izin vermez', async () => {
    const before = hashes().password
    expect(await auth.changePassword({ currentPassword: OLD, newPassword: NEW })).toBeNull()
    const after = hashes().password
    expect(after).not.toBe(before)
    expect(after).toMatch(/^\$2[aby]\$/)
    expect(after).not.toContain(NEW)
    expect(await verifySecret(NEW, after)).toBe(true)
    await expect(auth.login({ username: 'elif', password: OLD })).rejects.toBeInstanceOf(AppError)
    await expect(auth.login({ username: 'elif', password: NEW })).resolves.toMatchObject({
      username: 'elif'
    })
  })

  it('mevcut parola yanlışsa alan hatası verir ve hash değişmez', async () => {
    const before = hashes().password
    const err = await thrown(() =>
      auth.changePassword({ currentPassword: 'yanlis-parola', newPassword: NEW })
    )
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors).toEqual({ currentPassword: ['Mevcut parola hatalı.'] })
    expect(hashes().password).toBe(before)
  })

  it('yeni parola mevcutla aynıysa reddeder', async () => {
    const err = await thrown(() => auth.changePassword({ currentPassword: OLD, newPassword: OLD }))
    expect(err.code).toBe(AppErrorCode.VALIDATION_ERROR)
    expect(err.fieldErrors?.newPassword).toBeDefined()
  })

  it('oturum yoksa UNAUTHORIZED verir', async () => {
    auth.logout()
    const err = await thrown(() => auth.changePassword({ currentPassword: OLD, newPassword: NEW }))
    expect(err.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

describe('regenerateRecoveryCode', () => {
  it('yeni kodu bir kez döner; yalnızca hash saklanır, eski hash geçersiz olur', async () => {
    const result = await auth.regenerateRecoveryCode({ currentPassword: OLD })
    expect(result).toEqual({ recoveryCode: NEW_CODE })
    const stored = hashes().recovery
    expect(stored).not.toBe(oldRecoveryHash)
    expect(stored).not.toContain(NEW_CODE)
    expect(await verifySecret(normalizeRecoveryCode(NEW_CODE), stored)).toBe(true)
  })

  it('parola yanlışsa alan hatası verir ve kod değişmez', async () => {
    const err = await thrown(() => auth.regenerateRecoveryCode({ currentPassword: 'yanlis' }))
    expect(err.fieldErrors).toEqual({ currentPassword: ['Mevcut parola hatalı.'] })
    expect(hashes().recovery).toBe(oldRecoveryHash)
  })

  it('oturum yoksa UNAUTHORIZED verir', async () => {
    auth.logout()
    const err = await thrown(() => auth.regenerateRecoveryCode({ currentPassword: OLD }))
    expect(err.code).toBe(AppErrorCode.UNAUTHORIZED)
  })
})

describe('IPC kanalları', () => {
  const change = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('auth:change-password', (r) => auth.changePassword(r))
  const regen = (): ((p: unknown) => Promise<unknown>) =>
    createIpcHandler('auth:regenerate-recovery-code', (r) => auth.regenerateRecoveryCode(r))

  it('kanallar sözleşmede vardır; kurtarma kodunu okuyan kanal yoktur', () => {
    expect(ipcContract).toHaveProperty('auth:change-password')
    expect(ipcContract).toHaveProperty('auth:regenerate-recovery-code')
    expect(ipcContract).not.toHaveProperty('auth:get-recovery-code')
  })

  it('kısa yeni parola Türkçe alan hatasıyla reddedilir', async () => {
    const result = await change()({ currentPassword: OLD, newPassword: '123' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    const errors = (result as { fieldErrors: Record<string, string[]> }).fieldErrors
    expect(errors.newPassword?.[0]).toBe('Parola en az 6 karakter olmalı')
  })

  it('fazladan alan (tekrar) sunucuya kabul edilmez', async () => {
    const result = await change()({
      currentPassword: OLD,
      newPassword: NEW,
      newPasswordConfirm: NEW
    })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
  })

  it('yanlış mevcut parola VALIDATION_ERROR ve Mevcut parola hatalı. iletir', async () => {
    const result = await change()({ currentPassword: 'yanlis', newPassword: NEW })
    expect(result).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR',
      fieldErrors: { currentPassword: ['Mevcut parola hatalı.'] }
    })
  })

  it('geçerli istek başarılı döner', async () => {
    expect(await change()({ currentPassword: OLD, newPassword: NEW })).toEqual({
      ok: true,
      data: null
    })
    expect(await regen()({ currentPassword: NEW })).toEqual({
      ok: true,
      data: { recoveryCode: NEW_CODE }
    })
  })

  it('oturum yoksa UNAUTHORIZED iletilir', async () => {
    auth.logout()
    expect(await change()({ currentPassword: OLD, newPassword: NEW })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
    expect(await regen()({ currentPassword: OLD })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED'
    })
  })
})
