import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from '../db/migrations-loader'
import { runMigrations } from '../db/migration-runner'
import { createIpcHandler } from '../ipc/handler'
import { UserRepository } from '../repositories/user-repository'
import { SettingRepository } from '../repositories/setting-repository'
import { verifySecret } from '../security/password'
import { normalizeRecoveryCode } from '../security/recovery-code'
import { SetupService } from './setup-service'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
})

afterEach(() => {
  db.close()
})

const service = (generate?: () => string): SetupService =>
  new SetupService(db, new UserRepository(db), new SettingRepository(db), {
    bcryptCost: 4,
    ...(generate ? { generateRecoveryCode: generate } : {})
  })

interface UserRow {
  id: number
  username: string
  password_hash: string
  recovery_code_hash: string
  created_at: string
  updated_at: string
}
const users = (): UserRow[] => db.prepare('SELECT * FROM User').all() as UserRow[]

const request = { username: 'elif', password: 'gizli123' }

describe('SetupService.createInitialUser', () => {
  it('kullanıcıyı oluşturur ve ham kurtarma kodunu döndürür', async () => {
    const result = await service().createInitialUser(request)
    expect(result.username).toBe('elif')
    expect(result.recoveryCode).toMatch(/^MHT-[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){2}$/)
    expect(users()).toHaveLength(1)
    expect(users()[0]?.username).toBe('elif')
  })

  it('parolayı bcrypt ile hash’ler, ham parolayı saklamaz', async () => {
    await service().createInitialUser(request)
    const row = users()[0]
    expect(row?.password_hash).toMatch(/^\$2[aby]\$04\$/)
    expect(row?.password_hash).not.toContain('gizli123')
    expect(await verifySecret('gizli123', row?.password_hash ?? '')).toBe(true)
    expect(await verifySecret('yanlis', row?.password_hash ?? '')).toBe(false)
  })

  it('kurtarma kodunun kanonik biçimini hash’ler, ham kodu saklamaz', async () => {
    const { recoveryCode } = await service().createInitialUser(request)
    const row = users()[0]
    const hash = row?.recovery_code_hash ?? ''
    expect(hash).toMatch(/^\$2[aby]\$04\$/)
    expect(await verifySecret(normalizeRecoveryCode(recoveryCode), hash)).toBe(true)
    // Kullanıcı kodu küçük harfle, tiresiz veya boşluklu girse de aynı hash doğrulanır.
    expect(await verifySecret(normalizeRecoveryCode(recoveryCode.toLowerCase()), hash)).toBe(true)
    expect(await verifySecret(normalizeRecoveryCode(recoveryCode.replace(/-/g, ' ')), hash)).toBe(
      true
    )
    expect(await verifySecret(normalizeRecoveryCode('MHT-AAAA-AAAA-AAAA'), hash)).toBe(false)
  })

  it('veritabanındaki hiçbir sütunda ham parola veya ham kod bulunmaz', async () => {
    const { recoveryCode } = await service().createInitialUser(request)
    const dump = JSON.stringify(users()) + JSON.stringify(db.prepare('SELECT * FROM Setting').all())
    expect(dump).not.toContain('gizli123')
    expect(dump).not.toContain(recoveryCode)
    expect(dump).not.toContain(normalizeRecoveryCode(recoveryCode))
  })

  it('parola ve kurtarma kodu için farklı hash üretir', async () => {
    await service().createInitialUser(request)
    const row = users()[0]
    expect(row?.password_hash).not.toBe(row?.recovery_code_hash)
  })

  it('zaman damgalarını UTC ISO olarak yazar', async () => {
    await service().createInitialUser(request)
    const row = users()[0]
    expect(row?.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
    expect(row?.updated_at).toBe(row?.created_at)
  })

  it('üretilen kodu enjekte edilen üreticiden alır', async () => {
    const result = await service(() => 'MHT-2345-6789-ABCD').createInitialUser(request)
    expect(result.recoveryCode).toBe('MHT-2345-6789-ABCD')
  })

  it('kullanıcı varken BUSINESS_RULE ile reddeder ve ikinci kullanıcı eklemez', async () => {
    const svc = service()
    await svc.createInitialUser(request)
    await expect(
      svc.createInitialUser({ username: 'baska', password: 'gizli456' })
    ).rejects.toMatchObject({ code: 'BUSINESS_RULE' })
    expect(users()).toHaveLength(1)
    expect(users()[0]?.username).toBe('elif')
  })

  it('eşzamanlı iki çağrıdan yalnızca biri kullanıcı oluşturur', async () => {
    const svc = service()
    const results = await Promise.allSettled([
      svc.createInitialUser({ username: 'birinci', password: 'gizli123' }),
      svc.createInitialUser({ username: 'ikinci', password: 'gizli456' })
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect(users()).toHaveLength(1)
  })

  it('kullanıcı eklenince kurulum durumu tamamlanmış olur', async () => {
    const svc = service()
    expect(svc.getStatus()).toEqual({ isSetupComplete: false })
    await svc.createInitialUser(request)
    expect(svc.getStatus()).toEqual({ isSetupComplete: true })
  })
})

describe('setup:create-initial-user kanalı (IPC doğrulaması ile)', () => {
  const channel = (svc = service()) =>
    createIpcHandler('setup:create-initial-user', (r) => svc.createInitialUser(r))

  it('geçerli isteği standart yanıtla kaydeder', async () => {
    const result = await channel()(request)
    expect(result).toMatchObject({ ok: true, data: { username: 'elif' } })
    if (!result.ok) throw new Error('beklenmeyen hata')
    expect(Object.keys(result.data).sort()).toEqual(['recoveryCode', 'username'])
    expect(JSON.stringify(result)).not.toContain('gizli123')
    expect(users()).toHaveLength(1)
  })

  it('geçersiz alanları Türkçe alan hatalarıyla reddeder, hiçbir şey yazmaz', async () => {
    const result = await channel()({ username: 'ab', password: '123' })
    expect(result).toMatchObject({ ok: false, code: 'VALIDATION_ERROR' })
    if (result.ok) throw new Error('beklenmeyen başarı')
    expect(result.fieldErrors).toEqual({
      username: ['Kullanıcı adı en az 3 karakter olmalı'],
      password: ['Parola en az 6 karakter olmalı']
    })
    expect(JSON.stringify(result)).not.toContain('123"')
    expect(users()).toHaveLength(0)
  })

  it('fazla ve eksik alanı reddeder', async () => {
    expect(await channel()({ ...request, passwordConfirm: 'gizli123' })).toMatchObject({
      ok: false,
      code: 'VALIDATION_ERROR'
    })
    expect(await channel()({ username: 'elif' })).toMatchObject({ ok: false })
    expect(await channel()(undefined)).toMatchObject({ ok: false })
    expect(users()).toHaveLength(0)
  })

  it('kullanıcı varsa BUSINESS_RULE hatası döner ve kurtarma kodu vermez', async () => {
    const run = channel()
    await run(request)
    const second = await run({ username: 'baska', password: 'gizli456' })
    expect(second).toMatchObject({ ok: false, code: 'BUSINESS_RULE' })
    expect(JSON.stringify(second)).not.toContain('recoveryCode')
    expect(users()).toHaveLength(1)
  })

  it('iç hatada ayrıntı ve parola sızdırmaz', async () => {
    const run = channel()
    db.exec('DROP TABLE User')
    const result = await run(request)
    expect(result).toMatchObject({ ok: false, code: 'INTERNAL_ERROR' })
    expect(JSON.stringify(result)).not.toContain('gizli123')
    expect(JSON.stringify(result)).not.toContain('User')
  })
})
