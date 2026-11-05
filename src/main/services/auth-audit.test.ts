import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AuditLogRepository } from '../repositories/audit-log-repository'
import { SettingRepository } from '../repositories/setting-repository'
import { UserRepository } from '../repositories/user-repository'
import { AuditRecorder } from './audit-recorder'
import { AuthService } from './auth-service'
import { SetupService } from './setup-service'

const OLD = 'gizli123'
const NEW = 'yeniparola456'
const CODE = 'MHT-2345-6789-ABCD'

let db: Database.Database
let session: SessionStore
let auth: AuthService
let setupCode: string

interface Row {
  user_id: number | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: string | null
}
const rows = (): Row[] => db.prepare('SELECT * FROM AuditLog ORDER BY id').all() as Row[]
const actions = (): string[] => rows().map((r) => r.action)

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  const users = new UserRepository(db)
  const created = await new SetupService(db, users, new SettingRepository(db), {
    bcryptCost: 4
  }).createInitialUser({ username: 'elif', password: OLD })
  setupCode = created.recoveryCode
  session = new SessionStore()
  auth = new AuthService(db, session, users, { bcryptCost: 4, generateRecoveryCode: () => CODE })
})
afterEach(() => {
  db.close()
})

describe('oturum olayları', () => {
  it('başarılı giriş LOGIN, çıkış LOGOUT kaydı yazar (kullanıcıya bağlı)', async () => {
    await auth.login({ username: 'elif', password: OLD })
    auth.logout()
    expect(actions()).toEqual([AUDIT_ACTIONS.LOGIN, AUDIT_ACTIONS.LOGOUT])
    expect(rows()[0]).toMatchObject({ user_id: 1, entity_type: 'User', entity_id: '1' })
    expect(rows()[1]?.user_id).toBe(1)
  })

  it('başarısız giriş kayıt yazmaz', async () => {
    await expect(auth.login({ username: 'elif', password: 'yanlis' })).rejects.toThrow()
    expect(rows()).toHaveLength(0)
  })

  it('oturum yokken çıkış kayıt yazmaz', () => {
    auth.logout()
    expect(rows()).toHaveLength(0)
  })

  it('kayıt yazılamasa da giriş ve çıkış engellenmez', async () => {
    const broken = new AuditRecorder(db)
    broken.recordAction = () => {
      throw new Error('disk dolu')
    }
    const users = new UserRepository(db)
    const a = new AuthService(db, session, users, { bcryptCost: 4, audit: broken })
    await expect(a.login({ username: 'elif', password: OLD })).resolves.toMatchObject({
      username: 'elif'
    })
    expect(() => a.logout()).not.toThrow()
    expect(session.current()).toBeNull()
  })
})

describe('parola ve kurtarma kodu olayları', () => {
  beforeEach(async () => {
    await auth.login({ username: 'elif', password: OLD })
    db.prepare('DELETE FROM AuditLog').run()
  })

  it('parola değişimi PASSWORD_CHANGE kaydı yazar', async () => {
    await auth.changePassword({ currentPassword: OLD, newPassword: NEW })
    expect(actions()).toEqual([AUDIT_ACTIONS.PASSWORD_CHANGE])
    expect(rows()[0]).toMatchObject({ user_id: 1, entity_type: 'User', entity_id: '1' })
  })

  it('yanlış mevcut parolada kayıt yazılmaz', async () => {
    await expect(
      auth.changePassword({ currentPassword: 'yanlis', newPassword: NEW })
    ).rejects.toThrow()
    expect(rows()).toHaveLength(0)
  })

  it('kurtarma kodu yenileme RECOVERY_CODE_REGENERATE yazar; yeni kod kayda girmez', async () => {
    const result = await auth.regenerateRecoveryCode({ currentPassword: OLD })
    expect(actions()).toEqual([AUDIT_ACTIONS.RECOVERY_CODE_REGENERATE])
    expect(JSON.stringify(rows())).not.toContain(result.recoveryCode)
  })

  it('kurtarma koduyla sıfırlama PASSWORD_RESET yazar (oturumsuz da); kod ve parola kayda girmez', async () => {
    auth.logout()
    db.prepare('DELETE FROM AuditLog').run()
    await auth.resetPasswordWithRecoveryCode({ recoveryCode: setupCode, newPassword: NEW })
    expect(actions()).toEqual([AUDIT_ACTIONS.PASSWORD_RESET])
    expect(rows()[0]?.user_id).toBe(1)
    const dump = JSON.stringify(rows())
    expect(dump).not.toContain(setupCode)
    expect(dump).not.toContain(NEW)
  })

  it('yanlış kodla sıfırlama kayıt yazmaz', async () => {
    await expect(
      auth.resetPasswordWithRecoveryCode({ recoveryCode: 'MHT-2222-2222-2222', newPassword: NEW })
    ).rejects.toThrow()
    expect(rows()).toHaveLength(0)
  })

  it('kayıt yazılamazsa parola değişmez (tek transaction)', async () => {
    db.exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON AuditLog
      BEGIN SELECT RAISE(ABORT, 'yazma hatası'); END;`)
    const before = db.prepare('SELECT password_hash AS p FROM User').get()
    await expect(auth.changePassword({ currentPassword: OLD, newPassword: NEW })).rejects.toThrow()
    expect(db.prepare('SELECT password_hash AS p FROM User').get()).toEqual(before)
  })
})

describe('Denetim kayıtları listesi', () => {
  it('yazılan olaylar listede kullanıcı adıyla ve yeni sırayla görünür', async () => {
    await auth.login({ username: 'elif', password: OLD })
    await auth.changePassword({ currentPassword: OLD, newPassword: NEW })
    const { items, actions: known } = {
      items: new AuditLogRepository(db).list({ page: 1, pageSize: 10 }).items,
      actions: new AuditLogRepository(db).listActions()
    }
    expect(items.map((i) => i.action)).toEqual([AUDIT_ACTIONS.PASSWORD_CHANGE, AUDIT_ACTIONS.LOGIN])
    expect(items[0]?.username).toBe('elif')
    expect(known).toEqual([AUDIT_ACTIONS.LOGIN, AUDIT_ACTIONS.PASSWORD_CHANGE])
  })
})
