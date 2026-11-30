import type Database from 'better-sqlite3'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { sha256File } from '../backup/backup-engine'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from '../backup/backup-scheduler'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createIpcHandler } from '../ipc/handler'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'
import { FolderBackupService } from './folder-backup-service'
import { ManualBackupService } from './manual-backup-service'

let dir: string
let usb: string
let db: Database.Database
let session: SessionStore
let backups: BackupService
let scheduler: BackupScheduler
let chooseFolder: ReturnType<typeof vi.fn<() => Promise<string | null>>>
let minute = 0

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-folder-backup-'))
  usb = join(dir, 'USB')
  mkdirSync(usb)
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  new SettingRepository(db).set(CLEAN_SHUTDOWN_KEY, '1')
  session = new SessionStore()
  backups = new BackupService(db, {
    backupDir: join(dir, 'Yedekler'),
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  scheduler = new BackupScheduler(db, backups)
  scheduler.start()
  chooseFolder = vi.fn(() => Promise.resolve<string | null>(usb))
})

afterEach(() => {
  scheduler.stop()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(): FolderBackupService {
  const manual = new ManualBackupService(db, session, scheduler)
  return new FolderBackupService(db, session, { backups, scheduler, manual, chooseFolder })
}

const auditActions = (): string[] =>
  db.prepare('SELECT action FROM AuditLog ORDER BY id').pluck().all() as string[]

const folderRows = (): Record<string, unknown>[] =>
  db
    .prepare("SELECT status, file_name, sha256, error_code FROM BackupLog WHERE target = 'FOLDER'")
    .all() as Record<string, unknown>[]

describe('FolderBackupService.saveToFolder', () => {
  it('oturum yoksa reddedilir, klasör penceresi açılmaz', async () => {
    await expect(service().saveToFolder({})).rejects.toMatchObject({
      code: AppErrorCode.UNAUTHORIZED
    })
    expect(chooseFolder).not.toHaveBeenCalled()
  })

  it('kullanıcı vazgeçerse yedek alınmaz', async () => {
    session.start(1, 'elif')
    chooseFolder.mockResolvedValueOnce(null)
    expect(await service().saveToFolder({})).toEqual({ status: 'cancelled' })
    expect(backups.list().total).toBe(0)
  })

  it('yeni elle yedek alır, klasöre kopyalar, doğrular ve kaydeder', async () => {
    session.start(1, 'elif')
    const result = await service().saveToFolder({})

    expect(result).toMatchObject({ status: 'saved', folder: usb })
    if (result.status !== 'saved') throw new Error('kaydedilmedi')
    expect(readdirSync(usb)).toEqual([result.fileName])

    const local = backups.list().items.find((r) => r.target === 'LOCAL')
    expect(local?.kind).toBe('MANUAL')
    expect(await sha256File(join(usb, result.fileName))).toBe(local?.sha256)
    expect(folderRows()).toEqual([
      { status: 'OK', file_name: result.fileName, sha256: local?.sha256, error_code: null }
    ])
    expect(auditActions()).toEqual([
      AUDIT_ACTIONS.BACKUP_MANUAL_CREATE,
      AUDIT_ACTIONS.BACKUP_FOLDER_SAVE
    ])
    // Klasör yolu BackupLog'a ve denetim kaydına yazılmaz.
    const stored =
      JSON.stringify(db.prepare('SELECT * FROM BackupLog').all()) +
      JSON.stringify(db.prepare('SELECT * FROM AuditLog').all())
    expect(stored).not.toContain('USB')
    // Kopya kaydı ve denetim kaydı veri değişikliği sayılmaz.
    expect(scheduler.hasUnsavedChanges()).toBe(false)
  })

  it('seçilen mevcut yedeği kopyalar, yeni yedek almaz', async () => {
    session.start(1, 'elif')
    const existing = await backups.createLocalBackup('HOURLY')
    const result = await service().saveToFolder({ backupId: existing.id })
    expect(result).toMatchObject({ status: 'saved', fileName: existing.fileName })
    expect(backups.list().items.filter((r) => r.target === 'LOCAL')).toHaveLength(1)
  })

  it('geçersiz, silinmiş veya yerel olmayan yedek seçilirse pencere açılmadan reddedilir', async () => {
    session.start(1, 'elif')
    await expect(service().saveToFolder({ backupId: 999 })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })

    const pruned = await backups.createLocalBackup('HOURLY')
    db.prepare("UPDATE BackupLog SET pruned_at = 'x' WHERE id = ?").run(pruned.id)
    await expect(service().saveToFolder({ backupId: pruned.id })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })

    const kept = await backups.createLocalBackup('HOURLY')
    rmSync(join(dir, 'Yedekler', kept.fileName as string))
    await expect(service().saveToFolder({ backupId: kept.id })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })
    expect(chooseFolder).not.toHaveBeenCalled()
  })

  it('klasöre ulaşılamazsa anlaşılır hata, FAILED kaydı; denetim kaydı yazılmaz', async () => {
    session.start(1, 'elif')
    // Zamanlayıcı üzerinden alınır ki yedeğin kendi kaydı değişiklik sayılmasın.
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    const existing = run.record
    chooseFolder.mockResolvedValueOnce(join(dir, 'cikarilan-usb'))

    await expect(service().saveToFolder({ backupId: existing.id })).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_FAILED,
      message: expect.stringMatching(/USB bellek takılı mı/) as unknown
    })
    expect(folderRows()).toEqual([
      {
        status: 'FAILED',
        file_name: existing.fileName,
        sha256: null,
        error_code: 'TARGET_MISSING'
      }
    ])
    expect(auditActions()).toEqual([])
    expect(scheduler.hasUnsavedChanges()).toBe(false)
  })

  it('yeni yedekle kaydederken klasöre ulaşılamazsa yedek almadan hata döner', async () => {
    session.start(1, 'elif')
    chooseFolder.mockResolvedValueOnce(join(dir, 'cikarilan-usb'))
    await expect(service().saveToFolder({})).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_FAILED,
      message: expect.stringMatching(/USB bellek takılı mı/) as unknown
    })
    expect(backups.list().total).toBe(0)
    expect(auditActions()).toEqual([])
  })

  it('yedekleme kurulamadıysa ne yapılacağını söyleyen hata döner', async () => {
    session.start(1, 'elif')
    await expect(new FolderBackupService(db, session, null).saveToFolder({})).rejects.toMatchObject(
      { code: AppErrorCode.BUSINESS_RULE }
    )
  })
})

describe('backup:save-to-folder IPC', () => {
  it.each([
    [{ backupId: -1 }],
    [{ backupId: 1.5 }],
    [{ backupId: '1' }],
    [{ yol: 'C:\\' }],
    [null]
  ])('geçersiz istek reddedilir: %j', async (payload) => {
    session.start(1, 'elif')
    const s = service()
    const handler = createIpcHandler('backup:save-to-folder', (r) => s.saveToFolder(r))
    expect(await handler(payload)).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
    expect(chooseFolder).not.toHaveBeenCalled()
  })
})
