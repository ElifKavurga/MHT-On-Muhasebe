import type Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BackupKind,
  type BackupLogRecord,
  BackupTarget,
  DriveUploadStatus
} from '@shared/constants/backup'
import { AppErrorCode } from '@shared/constants/error-codes'
import { BackupScheduler } from '../backup/backup-scheduler'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { AppError } from '../errors/app-error'
import { DriveClient, type DriveAuth } from '../google/drive-client'
import { FakeDrive } from '../google/fake-drive'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'
import { DriveFolderService } from './drive-folder-service'
import {
  DRIVE_MAX_PERMANENT_ATTEMPTS,
  DRIVE_RETRY_BASE_MS,
  DRIVE_RETRY_MAX_MS,
  DriveUploadService,
  SHA256_PROPERTY,
  retryDelayMs
} from './drive-upload-service'

const MIN = 60 * 1000

let dir: string
let backupDir: string
let db: Database.Database
let drive: FakeDrive
let connected: boolean
let clock: number
let minute: number
let auth: DriveAuth

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  dir = mkdtempSync(join(tmpdir(), 'mht-drive-upload-'))
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  drive = new FakeDrive()
  connected = true
  clock = Date.UTC(2026, 10, 30, 10, 0)
  minute = 0
  auth = {
    getAccessToken: () =>
      connected
        ? Promise.resolve('ERISIM')
        : Promise.reject(new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, 'bağlı değil')),
    invalidateAccessToken: () => undefined
  }
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Her yedek farklı dakikaya düşsün diye yedek saati ilerler. */
function backupService(): BackupService {
  return new BackupService(db, {
    backupDir,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
}

function uploader(
  scheduler?: BackupScheduler,
  retention?: { apply(): Promise<unknown> }
): DriveUploadService {
  const client = new DriveClient(auth, drive.fetch)
  const bookkeeping = scheduler
    ? <T>(fn: () => T): T => scheduler.excludeFromChanges(fn)
    : undefined
  return new DriveUploadService(db, {
    client,
    folders: new DriveFolderService(db, client, undefined, bookkeeping),
    backupDir,
    appVersion: '0.1.0',
    isConnected: () => connected,
    bookkeeping,
    retention,
    now: () => new Date(clock)
  })
}

async function localBackup(kind: BackupKind = BackupKind.HOURLY): Promise<BackupLogRecord> {
  return backupService().createLocalBackup(kind)
}

const queue = () => new DriveUploadQueueRepository(db)
const driveRows = () =>
  new BackupLogRepository(db).list(1, 100, BackupTarget.DRIVE).items.sort((a, b) => a.id - b.id)
const folderId = () => new SettingRepository(db).get('google.drive_folder_id') ?? ''
const uploadedNames = () =>
  drive
    .filesIn(folderId())
    .sort((a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)))
    .map((f) => f.name)

/** Zamanı ilerletip (varsa) zamanlayıcıyı tetikler ve işlem bitene kadar bekler. */
async function advance(ms: number, service: DriveUploadService): Promise<void> {
  clock += ms
  await vi.advanceTimersByTimeAsync(ms)
  await service.whenIdle()
}

describe('retryDelayMs', () => {
  it('1, 2, 4, 8, 16, 32 dk, sonra saatte bir', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 30].map((n) => retryDelayMs(n) / MIN)).toEqual([
      1, 2, 4, 8, 16, 32, 60, 60, 60
    ])
    expect(retryDelayMs(1)).toBe(DRIVE_RETRY_BASE_MS)
    expect(retryDelayMs(1000)).toBe(DRIVE_RETRY_MAX_MS)
  })
})

describe('DriveUploadService', () => {
  it('yerel yedeği klasöre yükler; boyut/md5 tutar, sha256 appProperties’te, kayıtlar yazılır', async () => {
    const s = uploader()
    const record = await localBackup()
    s.enqueue(record)
    await s.whenIdle()

    const files = drive.filesIn(folderId())
    expect(files).toHaveLength(1)
    const file = files[0]
    const local = readFileSync(join(backupDir, record.fileName ?? ''))
    expect(file?.name).toBe(record.fileName)
    expect(file?.appProperties?.[SHA256_PROPERTY]).toBe(record.sha256)
    expect(
      createHash('md5')
        .update(file?.content ?? new Uint8Array())
        .digest('hex')
    ).toBe(createHash('md5').update(local).digest('hex'))

    const item = queue().getByBackupLogId(record.id)
    expect(item?.status).toBe(DriveUploadStatus.UPLOADED)
    expect(item?.driveFileId).toBe(file?.id)
    expect(driveRows()).toMatchObject([
      {
        target: 'DRIVE',
        status: 'OK',
        kind: 'HOURLY',
        sha256: record.sha256,
        fileName: record.fileName
      }
    ])
  })

  it('Google bağlı değilse kuyruğa eklemez, Drive’a istek gitmez', async () => {
    connected = false
    const s = uploader()
    s.enqueue(await localBackup())
    await s.whenIdle()
    expect(queue().listAll()).toHaveLength(0)
    expect(drive.requests).toHaveLength(0)
  })

  it('geçici hatada (ağ) 1 dk sonra, ikincisinde 2 dk sonra yeniden dener', async () => {
    const s = uploader()
    const record = await localBackup()
    drive.failNext = ['network']
    s.enqueue(record)
    await s.whenIdle()
    let item = queue().getByBackupLogId(record.id)
    expect(item).toMatchObject({ status: 'PENDING', attempts: 1, lastErrorCode: 'NETWORK' })
    expect(Date.parse(item?.nextAttemptAt ?? '')).toBe(clock + MIN)

    drive.failNext = [503]
    await advance(MIN, s)
    item = queue().getByBackupLogId(record.id)
    expect(item).toMatchObject({ status: 'PENDING', attempts: 2, lastErrorCode: 'SERVER' })
    expect(Date.parse(item?.nextAttemptAt ?? '')).toBe(clock + 2 * MIN)

    await advance(MIN, s)
    expect(queue().getByBackupLogId(record.id)?.status).toBe('PENDING')
    await advance(MIN, s)
    expect(queue().getByBackupLogId(record.id)).toMatchObject({ status: 'UPLOADED', attempts: 3 })
    expect(driveRows()).toHaveLength(1)
  })

  it('bağlantı hatasında diğer bekleyenler deneme sayılmadan ertelenir', async () => {
    connected = false
    const older = await localBackup()
    const newer = await localBackup()
    // Bağlantı yokken birikmiş iki kayıt (ör. önceki oturumdan).
    queue().enqueue(older.id, new Date(clock).toISOString())
    queue().enqueue(newer.id, new Date(clock).toISOString())
    connected = true
    const s = uploader()
    drive.failNext = ['network']
    s.kick()
    await s.whenIdle()
    expect(queue().getByBackupLogId(newer.id)?.attempts).toBe(1)
    expect(queue().getByBackupLogId(older.id)).toMatchObject({ status: 'PENDING', attempts: 0 })
    expect(Date.parse(queue().getByBackupLogId(older.id)?.nextAttemptAt ?? '')).toBe(clock + MIN)
  })

  it('en son yedek her zaman önce gönderilir', async () => {
    connected = false
    const first = await localBackup()
    const second = await localBackup()
    const third = await localBackup()
    const now = new Date(clock).toISOString()
    for (const r of [first, third, second]) queue().enqueue(r.id, now)
    connected = true
    const s = uploader()
    s.kick()
    await s.whenIdle()
    expect(uploadedNames()).toEqual([third.fileName, second.fileName, first.fileName])
  })

  it('uygulama yeniden açılınca kuyruk kaldığı yerden devam eder', async () => {
    const first = uploader()
    const record = await localBackup()
    drive.failNext = [500]
    first.enqueue(record)
    await first.whenIdle()
    first.stop()
    expect(queue().getByBackupLogId(record.id)?.status).toBe('PENDING')

    // Yeni oturum: zamanı gelmemişse zamanlayıcı kurulur, gelince yüklenir.
    const second = uploader()
    await second.start()
    await second.whenIdle()
    expect(queue().getByBackupLogId(record.id)?.status).toBe('PENDING')
    await advance(MIN, second)
    expect(queue().getByBackupLogId(record.id)?.status).toBe('UPLOADED')
    second.stop()
  })

  it('geçici olmayan hata 3 denemede kalıcı hata olur; BackupLog’a DRIVE/FAILED yazılır', async () => {
    const s = uploader()
    const record = await localBackup()
    drive.failNext = [400]
    s.enqueue(record)
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)?.attempts).toBe(1)
    drive.failNext = [400]
    await advance(MIN, s)
    drive.failNext = [400]
    await advance(2 * MIN, s)
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'FAILED',
      attempts: DRIVE_MAX_PERMANENT_ATTEMPTS,
      lastErrorCode: 'OTHER'
    })
    expect(driveRows()).toMatchObject([
      { status: 'FAILED', errorCode: 'OTHER', fileName: record.fileName, sha256: null }
    ])
    await advance(DRIVE_RETRY_MAX_MS, s)
    expect(drive.filesIn(folderId())).toHaveLength(0)
  })

  it('md5 tutmazsa bozuk kopya çöpe taşınır, yeniden denenir', async () => {
    const s = uploader()
    const record = await localBackup()
    drive.corruptUploads = true
    s.enqueue(record)
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'PENDING',
      lastErrorCode: 'CHECKSUM_MISMATCH'
    })
    expect(drive.filesIn(folderId())).toHaveLength(0)
    expect([...drive.files.values()].filter((f) => f.trashed)).toHaveLength(1)

    drive.corruptUploads = false
    await advance(MIN, s)
    expect(queue().getByBackupLogId(record.id)?.status).toBe('UPLOADED')
    expect(drive.filesIn(folderId())).toHaveLength(1)
  })

  it('aynı yedek Drive’da zaten varsa (yarıda kalan işlem) ikinci kez yüklenmez', async () => {
    const s = uploader()
    const record = await localBackup()
    const folder = await new DriveFolderService(
      db,
      new DriveClient(auth, drive.fetch)
    ).ensureFolder()
    const content = readFileSync(join(backupDir, record.fileName ?? ''))
    const existing = drive.addFile({
      name: record.fileName ?? '',
      parents: [folder],
      content,
      appProperties: { [SHA256_PROPERTY]: record.sha256 ?? '' }
    })
    s.enqueue(record)
    await s.whenIdle()
    expect(drive.filesIn(folder)).toHaveLength(1)
    expect(queue().getByBackupLogId(record.id)?.driveFileId).toBe(existing.id)
    expect(drive.requests.some((r) => r.method === 'PUT')).toBe(false)
  })

  it('yerel dosyası saklama kuralıyla silinmiş bekleyen kayıt düşürülür', async () => {
    connected = false
    const record = await localBackup()
    queue().enqueue(record.id, new Date(clock).toISOString())
    new BackupLogRepository(db).markPruned(record.id, new Date(clock).toISOString())
    connected = true
    const s = uploader()
    s.kick()
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'DROPPED',
      lastErrorCode: 'SOURCE_MISSING'
    })
    expect(drive.requests.some((r) => r.method === 'PUT')).toBe(false)
  })

  it('bağlantı koparsa deneme sayılmaz; yeniden bağlanınca hemen gönderilir', async () => {
    const s = uploader()
    const record = await localBackup()
    s.enqueue(record)
    connected = false
    await s.whenIdle()
    // Bağlı değilken kuyruk hiç çalışmaz.
    expect(queue().getByBackupLogId(record.id)).toMatchObject({ status: 'PENDING', attempts: 0 })

    connected = true
    s.onConnected()
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)?.status).toBe('UPLOADED')
  })

  it('istek sırasında izin geri alınırsa kayıt bekletilir, deneme sayılmaz', async () => {
    const s = uploader()
    const record = await localBackup()
    auth.getAccessToken = () => {
      connected = false
      return Promise.reject(new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, 'yeniden bağlan'))
    }
    s.enqueue(record)
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      lastErrorCode: 'AUTH'
    })
  })

  it('belirteç yenilemesi Google’a ulaşamazsa (bağlantı kaydı duruyor) ağ hatası sayılır', async () => {
    const s = uploader()
    const record = await localBackup()
    auth.getAccessToken = () =>
      Promise.reject(new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, 'Google’a ulaşılamadı'))
    s.enqueue(record)
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastErrorCode: 'NETWORK'
    })
  })

  it('ilk bağlantıda yalnızca en son yerel yedek kuyruğa girer', async () => {
    connected = false
    await localBackup()
    await localBackup()
    const latest = await localBackup()
    connected = true
    const s = uploader()
    s.onConnected()
    await s.whenIdle()
    expect(
      queue()
        .listAll()
        .map((q) => q.backupLogId)
    ).toEqual([latest.id])
    expect(uploadedNames()).toEqual([latest.fileName])
  })

  it('zamanlayıcıyla: her yedek kuyruğa girer, kuyruk yazmaları yeni yedek tetiklemez', async () => {
    const scheduler = new BackupScheduler(db, backupService())
    const s = uploader(scheduler)
    scheduler.addCreatedListener((r) => {
      s.enqueue(r)
    })
    new SettingRepository(db).set('test.key', 'x')
    const result = await scheduler.run(BackupKind.HOURLY)
    expect(result.status).toBe('created')
    await s.whenIdle()
    expect(drive.filesIn(folderId())).toHaveLength(1)
    // Drive klasör kimliği ayarı, kuyruk ve DRIVE kaydı veri değişikliği sayılmaz.
    expect(scheduler.hasUnsavedChanges()).toBe(false)
    expect((await scheduler.run(BackupKind.HOURLY)).status).toBe('skipped')
  })

  it('yükleme turu bitince Drive temizliği bir kez çalışır; temizlik hatası yüklemeyi bozmaz', async () => {
    const apply = vi.fn(() => Promise.reject(new Error('temizlik hatası')))
    const s = uploader(undefined, { apply })
    connected = false
    const a = await localBackup()
    const b = await localBackup()
    queue().enqueue(a.id, new Date(clock).toISOString())
    queue().enqueue(b.id, new Date(clock).toISOString())
    connected = true
    s.kick()
    await s.whenIdle()
    expect(apply).toHaveBeenCalledTimes(1)
    expect(
      queue()
        .listAll()
        .map((q) => q.status)
    ).toEqual(['UPLOADED', 'UPLOADED'])
  })

  it('hiçbir dosya gönderilmediyse temizlik çalışmaz', async () => {
    const apply = vi.fn(() => Promise.resolve())
    const s = uploader(undefined, { apply })
    drive.failNext = ['network']
    s.enqueue(await localBackup())
    await s.whenIdle()
    expect(apply).not.toHaveBeenCalled()
  })

  it('özet sayıları döndürür', async () => {
    const s = uploader()
    s.enqueue(await localBackup())
    await s.whenIdle()
    expect(s.summary()).toEqual({ PENDING: 0, UPLOADED: 1, FAILED: 0, DROPPED: 0 })
  })
})

describe('DriveUploadService: bozuk yerel yedek (S9-A4.3)', () => {
  it('sağlama toplamı kayıtla tutmayan dosya Drive’a gönderilmez, sonunda kalıcı hata olur', async () => {
    const s = uploader()
    const record = await localBackup()
    writeFileSync(join(backupDir, record.fileName ?? ''), 'sonradan bozuldu')

    s.enqueue(record)
    await s.whenIdle()
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'PENDING',
      lastErrorCode: 'CHECKSUM_MISMATCH'
    })
    for (let i = 1; i < DRIVE_MAX_PERMANENT_ATTEMPTS; i++) await advance(DRIVE_RETRY_MAX_MS, s)

    expect(queue().getByBackupLogId(record.id)?.status).toBe('FAILED')
    expect(drive.filesIn(folderId())).toHaveLength(0)
    expect(driveRows().map((r) => r.status)).toEqual(['FAILED'])
  })
})
