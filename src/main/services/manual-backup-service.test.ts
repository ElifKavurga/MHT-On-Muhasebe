import type Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from '../backup/backup-scheduler'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'
import { BACKUP_BUSY_MESSAGE, ManualBackupService } from './manual-backup-service'

let dir: string
let backupDir: string
let db: Database.Database
let session: SessionStore
let scheduler: BackupScheduler
let minute = 0

function makeScheduler(target = backupDir): BackupScheduler {
  const backups = new BackupService(db, {
    backupDir: target,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  const s = new BackupScheduler(db, backups)
  s.start()
  return s
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-manual-backup-'))
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  new SettingRepository(db).set(CLEAN_SHUTDOWN_KEY, '1')
  session = new SessionStore()
  scheduler = makeScheduler()
})

afterEach(() => {
  scheduler.stop()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const auditActions = (): string[] =>
  db.prepare('SELECT action FROM AuditLog ORDER BY id').pluck().all() as string[]

const backupFiles = (): string[] => {
  try {
    return readdirSync(backupDir).filter((f) => f.endsWith('.db.gz'))
  } catch {
    return []
  }
}

describe('ManualBackupService.createNow', () => {
  it('oturum yoksa reddedilir, yedek alınmaz', async () => {
    const service = new ManualBackupService(db, session, scheduler)
    await expect(service.createNow()).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
    expect(backupFiles()).toEqual([])
  })

  it('değişiklik olmasa da MANUAL yedek alır ve denetim kaydı yazar', async () => {
    session.start(1, 'elif')
    expect(scheduler.hasUnsavedChanges()).toBe(false)

    const record = await new ManualBackupService(db, session, scheduler).createNow()

    expect(record).toMatchObject({ kind: 'MANUAL', target: 'LOCAL', status: 'OK' })
    expect(backupFiles()).toEqual([record.fileName])
    const audit = db
      .prepare('SELECT user_id, action, entity_type, entity_id, details FROM AuditLog')
      .get() as Record<string, unknown>
    expect(audit).toMatchObject({
      user_id: 1,
      action: AUDIT_ACTIONS.BACKUP_MANUAL_CREATE,
      entity_type: 'BackupLog',
      entity_id: String(record.id)
    })
    expect(audit.details).toBe(JSON.stringify({ tür: 'MANUAL', boyut: record.sizeBytes }))
  })

  it('denetim kaydı değişiklik sayılmaz; sonraki saatlik kontrol yedek almaz', async () => {
    session.start(1, 'elif')
    await new ManualBackupService(db, session, scheduler).createNow()
    expect(scheduler.hasUnsavedChanges()).toBe(false)
    expect(await scheduler.run('HOURLY')).toEqual({ status: 'skipped' })
  })

  it('başka yedek sürerken anlaşılır hata döner', async () => {
    session.start(1, 'elif')
    new SettingRepository(db).set('test.key', 'x')
    const hourly = scheduler.run('HOURLY')
    await expect(new ManualBackupService(db, session, scheduler).createNow()).rejects.toMatchObject(
      { code: AppErrorCode.BUSINESS_RULE, message: BACKUP_BUSY_MESSAGE }
    )
    await hourly
    expect(auditActions()).toEqual([])
  })

  it('yedek alınamazsa BACKUP_FAILED döner, denetim kaydı yazılmaz', async () => {
    session.start(1, 'elif')
    scheduler.stop()
    const blocked = join(dir, 'dosya-olan-yol')
    writeFileSync(blocked, 'klasör değil')
    scheduler = makeScheduler(blocked)
    await expect(new ManualBackupService(db, session, scheduler).createNow()).rejects.toMatchObject(
      { code: AppErrorCode.BACKUP_FAILED }
    )
    expect(auditActions()).toEqual([])
  })

  it('zamanlayıcı kurulamadıysa ne yapılacağını söyleyen hata döner', async () => {
    session.start(1, 'elif')
    await expect(new ManualBackupService(db, session, null).createNow()).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: expect.stringContaining('yeniden açın') as unknown
    })
  })
})

describe('backup:create-now IPC', () => {
  it('istek yükü kabul etmez (Zod)', async () => {
    session.start(1, 'elif')
    const service = new ManualBackupService(db, session, scheduler)
    const handler = createIpcHandler('backup:create-now', () => service.createNow())
    const invalid = await handler({ force: true })
    expect(invalid).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(backupFiles()).toEqual([])

    const valid = await handler(undefined)
    expect(valid.ok).toBe(true)
  })

  it('oturumsuz çağrı UNAUTHORIZED döner', async () => {
    const service = new ManualBackupService(db, session, scheduler)
    const handler = createIpcHandler('backup:create-now', () => service.createNow())
    expect(await handler(undefined)).toMatchObject({ ok: false, code: AppErrorCode.UNAUTHORIZED })
  })
})
