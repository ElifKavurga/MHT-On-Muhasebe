import type Database from 'better-sqlite3'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from '../backup/backup-scheduler'
import { completePendingRestore } from '../backup/restore-complete'
import { readRestoreMarker } from '../backup/restore-swap'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { DriveClient, type DriveAuth } from '../google/drive-client'
import { FakeDrive } from '../google/fake-drive'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'
import { DRIVE_FOLDER_NAME, DriveFolderService } from './drive-folder-service'
import type { GoogleAuthService } from './google-auth-service'
import { type DatabaseHandle, RestoreService } from './restore-service'
import {
  DOWNLOAD_DISK_FULL_MESSAGE,
  DOWNLOAD_NO_ACCESS_MESSAGE,
  DRIVE_BACKUP_GONE_MESSAGE,
  DRIVE_DOWNLOAD_CORRUPT_MESSAGE,
  DRIVE_UNREACHABLE_MESSAGE,
  GOOGLE_UNAVAILABLE_SETUP_MESSAGE,
  SETUP_DONE_MESSAGE,
  SetupRestoreService
} from './setup-restore-service'

/**
 * S5-A6.1: kurulum sihirbazında "Yedekten geri dön". Kaynak: kullanıcısı ve verisi olan bir
 * kurulumun yedeği sahte Drive'a yüklenir. Hedef: kullanıcısı olmayan yeni kurulum.
 */

const SCHEMA_VERSION = Math.max(...loadMigrations().map((m) => m.version))
const FOLDER_MIME = 'application/vnd.google-apps.folder'

let dir: string
let dbPath: string
let db: Database.Database
let closed: boolean
let drive: FakeDrive
let googleState: 'connected' | 'disconnected' | 'disabled'
let relaunch: ReturnType<typeof vi.fn<() => void>>
let scheduler: BackupScheduler | null
let minute = 0

const auth: DriveAuth = {
  getAccessToken: () => Promise.resolve('ERISIM'),
  invalidateAccessToken: () => undefined
}

/** Yalnızca kurulumda kullanılan Google yöntemleri. */
function fakeGoogle() {
  return {
    getStatusUnchecked: vi.fn(() =>
      Promise.resolve({ state: googleState, connectedAt: null, mailAllowed: false })
    ),
    connectUnchecked: vi.fn(() =>
      Promise.resolve({ status: 'connected' as const, hasRefreshToken: true })
    ),
    cancelUnchecked: vi.fn(() => ({ cancelled: false }))
  }
}
let google: ReturnType<typeof fakeGoogle>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-setup-restore-'))
  dbPath = join(dir, 'mht_local.db')
  db = openDatabase(dbPath, loadMigrations())
  closed = false
  drive = new FakeDrive()
  googleState = 'connected'
  relaunch = vi.fn<() => void>()
  google = fakeGoogle()
  scheduler = null
})

afterEach(() => {
  scheduler?.stop()
  if (!closed) db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(
  options: { withDrive?: boolean; fetchImpl?: typeof drive.fetch } = {}
): SetupRestoreService {
  const backups = new BackupService(db, {
    backupDir: join(dir, 'Yedekler'),
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  scheduler = new BackupScheduler(db, backups)
  const handle: DatabaseHandle = {
    dbPath,
    close: () => {
      db.close()
      closed = true
    },
    relaunch
  }
  const restore = new RestoreService(db, new SessionStore(), backups, () => Promise.resolve(null), {
    appSchemaVersion: SCHEMA_VERSION,
    scheduler,
    database: handle
  })
  const client = new DriveClient(auth, options.fetchImpl ?? drive.fetch)
  return new SetupRestoreService(db, {
    restore,
    google: google as unknown as GoogleAuthService,
    drive:
      options.withDrive === false ? null : { client, folders: new DriveFolderService(db, client) },
    downloadDir: join(dir, 'Indirilenler')
  })
}

/**
 * Başka bir kurulum: kullanıcı + firma unvanı, elle yedek alınır, uygulamanın yüklediği gibi
 * (ad, sha256 ve tür özelliğiyle) Drive'daki klasöre konur.
 */
async function sourceBackupInDrive(folderId: string, unvan = 'Yedekteki Firma Ltd.') {
  const srcDir = mkdtempSync(join(tmpdir(), 'mht-setup-src-'))
  try {
    const src = openDatabase(join(srcDir, 'kaynak.db'), loadMigrations())
    src
      .prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', '$2b$10$sahte')")
      .run()
    new SettingRepository(src).set('company.title', unvan)
    new SettingRepository(src).set(CLEAN_SHUTDOWN_KEY, '1')
    const record = await new BackupService(src, {
      backupDir: join(srcDir, 'Yedekler'),
      appVersion: '0.1.0',
      now: () => new Date(2026, 10, 29, 18, minute++)
    }).createLocalBackup('MANUAL')
    src.close()
    const content = readFileSync(join(srcDir, 'Yedekler', record.fileName ?? ''))
    return drive.addFile({
      name: record.fileName ?? '',
      parents: [folderId],
      content,
      appProperties: { sha256: record.sha256 ?? '', kind: 'MANUAL', appVersion: '0.1.0' }
    })
  } finally {
    rmSync(srcDir, { recursive: true, force: true })
  }
}

const folder = () => drive.addFile({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME })

describe('SetupRestoreService: kullanıcı varken', () => {
  it('tüm kanallar reddedilir', async () => {
    db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
    const s = service()
    const calls: (() => unknown)[] = [
      () => s.googleStatus(),
      () => s.googleConnect(),
      () => s.googleCancelConnect(),
      () => s.listDriveBackups(),
      () => s.downloadDriveBackup({ fileId: 'id1' }),
      () => s.pickRestoreFile(),
      () => s.restore({ token: 'a'.repeat(32) })
    ]
    for (const call of calls) {
      await expect(Promise.resolve().then(call)).rejects.toMatchObject({
        code: AppErrorCode.BUSINESS_RULE,
        message: SETUP_DONE_MESSAGE
      })
    }
    expect(google.connectUnchecked).not.toHaveBeenCalled()
    expect(drive.requests).toHaveLength(0)
  })
})

describe('SetupRestoreService: Drive listesi', () => {
  it('Google bağlı değilse liste istenmez', async () => {
    googleState = 'disconnected'
    await expect(service().listDriveBackups()).rejects.toMatchObject({
      code: AppErrorCode.GOOGLE_AUTH_FAILED
    })
    expect(drive.requests).toHaveLength(0)
  })

  it('Google yapılandırılmamışsa dosyadan geri dönmeye yönlendirir', async () => {
    await expect(service({ withDrive: false }).listDriveBackups()).rejects.toMatchObject({
      message: GOOGLE_UNAVAILABLE_SETUP_MESSAGE
    })
  })

  it('klasör yoksa boş liste; klasör oluşturulmaz', async () => {
    expect(await service().listDriveBackups()).toEqual({ folderFound: false, items: [] })
    expect(drive.requests.some((r) => r.method === 'POST')).toBe(false)
  })

  it('yalnızca uygulamanın yüklediği yedekler, en yeni üstte', async () => {
    const f = folder()
    const older = await sourceBackupInDrive(f.id)
    const newer = await sourceBackupInDrive(f.id)
    drive.addFile({ name: 'not.txt', parents: [f.id] })
    drive.addFile({ name: 'mht-20261129-1000-0.1.0.db.gz', parents: [f.id] })
    const list = await service().listDriveBackups()
    expect(list.folderFound).toBe(true)
    expect(list.items.map((i) => i.fileId)).toEqual([newer.id, older.id])
    expect(list.items[0]).toMatchObject({ kind: 'MANUAL', fileName: newer.name })
    expect(list.items[0]?.sizeBytes).toBe(newer.content?.byteLength)
  })

  it('internet yoksa ne yapılacağını söyler', async () => {
    folder()
    drive.offline = 'ENOTFOUND'
    await expect(service().listDriveBackups()).rejects.toMatchObject({
      message: DRIVE_UNREACHABLE_MESSAGE
    })
  })
})

describe('SetupRestoreService: indirme ve geri yükleme', () => {
  it('indir → sağlama toplamı → doğrulama → geri yükleme; yeniden açılışta yedekteki kullanıcı', async () => {
    const f = folder()
    const file = await sourceBackupInDrive(f.id)
    // Yeni kurulumda kullanıcı hiç oluşturulmadan firma unvanı girilmiş olabilir.
    new SettingRepository(db).set('company.title', 'Yarım Kurulum')
    const s = service()

    const picked = await s.downloadDriveBackup({ fileId: file.id })
    expect(picked).toMatchObject({ status: 'picked', fileName: file.name, checksumKnown: true })
    expect(await s.restore({ token: picked.token })).toEqual({ status: 'restarting' })
    expect(relaunch).toHaveBeenCalledTimes(1)
    expect(closed).toBe(true)
    // İndirilen geçici dosya silindi.
    expect(readdirSync(join(dir, 'Indirilenler'))).toEqual([])
    expect((readRestoreMarker(dbPath) as { userId: number | null }).userId).toBeNull()

    // "Yeniden açılış": kullanıcı ve veri yedekten gelir, denetim kaydı kullanıcısız yazılır.
    const reopened = openDatabase(dbPath, loadMigrations())
    try {
      expect(completePendingRestore(reopened, dbPath)).toBe('completed')
      expect(reopened.prepare('SELECT username FROM User').pluck().all()).toEqual(['elif'])
      expect(new SettingRepository(reopened).get('company.title')).toBe('Yedekteki Firma Ltd.')
      expect(
        reopened.prepare("SELECT user_id FROM AuditLog WHERE action = 'BACKUP_RESTORE'").all()
      ).toEqual([{ user_id: null }])
      // Önceki (boş) veri PRE_RESTORE olarak yerelde yedeklendi.
      expect(
        reopened.prepare("SELECT COUNT(*) FROM BackupLog WHERE kind = 'PRE_RESTORE'").pluck().get()
      ).toBe(1)
    } finally {
      reopened.close()
    }
  })

  it('indirilen dosya Drive’daki sağlama toplamıyla tutmazsa reddedilir, dosya silinir', async () => {
    const f = folder()
    const file = await sourceBackupInDrive(f.id)
    const stored = drive.files.get(file.id)
    if (stored?.appProperties) stored.appProperties['sha256'] = 'f'.repeat(64)
    await expect(service().downloadDriveBackup({ fileId: file.id })).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_INVALID,
      message: DRIVE_DOWNLOAD_CORRUPT_MESSAGE
    })
    expect(readdirSync(join(dir, 'Indirilenler'))).toEqual([])
    expect(existsSync(join(dir, 'restore-pending.json'))).toBe(false)
  })

  it('Drive’da artık olmayan veya uygulamaya ait olmayan dosya indirilmez', async () => {
    const f = folder()
    const foreign = drive.addFile({ name: 'baska.db.gz', parents: [f.id] })
    await expect(service().downloadDriveBackup({ fileId: foreign.id })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND,
      message: DRIVE_BACKUP_GONE_MESSAGE
    })
    await expect(service().downloadDriveBackup({ fileId: 'yok' })).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND
    })
  })

  it('indirme yarıda kesilirse yarım dosya kalmaz', async () => {
    const f = folder()
    const file = await sourceBackupInDrive(f.id)
    const real = drive.fetch
    const patched = service({
      fetchImpl: (url: string, init?: RequestInit) =>
        url.includes('alt=media') ? Promise.reject(new TypeError('fetch failed')) : real(url, init)
    })
    await expect(patched.downloadDriveBackup({ fileId: file.id })).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE,
      message: DRIVE_UNREACHABLE_MESSAGE
    })
    expect(readdirSync(join(dir, 'Indirilenler'))).toEqual([])
  })

  it('bozuk yedek doğrulamada reddedilir; mevcut veri değişmez, yeniden başlatılmaz', async () => {
    const f = folder()
    const content = new TextEncoder().encode('bu bir yedek değil')
    const { createHash } = await import('node:crypto')
    const sha = createHash('sha256').update(content).digest('hex')
    const bad = drive.addFile({
      name: 'mht-20261129-1000-0.1.0.db.gz',
      parents: [f.id],
      content,
      appProperties: { sha256: sha, kind: 'HOURLY' }
    })
    new SettingRepository(db).set('company.title', 'Değişmemeli')
    const s = service()
    const picked = await s.downloadDriveBackup({ fileId: bad.id })
    await expect(s.restore({ token: picked.token })).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_INVALID
    })
    expect(relaunch).not.toHaveBeenCalled()
    expect(new SettingRepository(db).get('company.title')).toBe('Değişmemeli')
  })
})

describe('SetupRestoreService: indirirken disk sorunu (S9-A4.3)', () => {
  it.each([
    ['ENOSPC', DOWNLOAD_DISK_FULL_MESSAGE],
    ['EPERM', DOWNLOAD_NO_ACCESS_MESSAGE]
  ])('%s internet hatası sayılmaz, yarım dosya kalmaz', async (code, message) => {
    const file = await sourceBackupInDrive(folder().id)
    const real = drive.fetch
    const s = service({
      fetchImpl: (url, init) =>
        url.includes('alt=media')
          ? Promise.resolve(
              new Response(
                new ReadableStream({
                  start: (c) => {
                    c.error(Object.assign(new Error('yazılamadı'), { code }))
                  }
                })
              )
            )
          : real(url, init)
    })
    await expect(s.downloadDriveBackup({ fileId: file.id })).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_FAILED,
      message
    })
    expect(readdirSync(join(dir, 'Indirilenler'))).toEqual([])
  })
})
