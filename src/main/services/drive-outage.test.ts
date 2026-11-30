// S5-A5.4: İnternet kesintisi. Gerçek zamanlayıcı, gerçek yerel yedek motoru ve sahte Drive ile uçtan
// uca: kesinti altında yedekler kuyruğa girer, uygulama ve yerel yedek etkilenmez; bağlantı gelince
// kuyruk sırayla boşalır, en son yedek önce gider; yarıda kesilen yükleme çift kopya bırakmaz.
import type Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BackupKind, BackupTarget } from '@shared/constants/backup'
import { SessionStore } from '../auth/session-store'
import { BackupScheduler } from '../backup/backup-scheduler'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { DriveClient, type DriveAuth, uploadTimeoutMs } from '../google/drive-client'
import { FakeDrive } from '../google/fake-drive'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupQueryService } from './backup-query-service'
import { BackupService } from './backup-service'
import { DriveFolderService } from './drive-folder-service'
import { DriveUploadService } from './drive-upload-service'

const MIN = 60 * 1000

let dir: string
let backupDir: string
let db: Database.Database
let drive: FakeDrive
let clock: number
let minute: number
let online: boolean
const auth: DriveAuth = {
  getAccessToken: () => Promise.resolve('ERISIM'),
  invalidateAccessToken: () => undefined
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  dir = mkdtempSync(join(tmpdir(), 'mht-drive-outage-'))
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  drive = new FakeDrive()
  clock = Date.UTC(2026, 10, 30, 10, 0)
  minute = 0
  online = true
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function setup(options: { isOnline?: boolean } = {}) {
  const backups = new BackupService(db, {
    backupDir,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  const scheduler = new BackupScheduler(db, backups)
  const bookkeeping = <T>(fn: () => T): T => scheduler.excludeFromChanges(fn)
  const client = new DriveClient(auth, drive.fetch)
  const uploads = new DriveUploadService(db, {
    client,
    folders: new DriveFolderService(db, client, undefined, bookkeeping),
    backupDir,
    appVersion: '0.1.0',
    isConnected: () => true,
    isOnline: options.isOnline ? () => online : undefined,
    onlinePollMs: 5000,
    bookkeeping,
    now: () => new Date(clock)
  })
  scheduler.addCreatedListener((r) => {
    uploads.enqueue(r)
  })
  return { scheduler, uploads }
}

const queue = () => new DriveUploadQueueRepository(db)
const folderId = () => new SettingRepository(db).get('google.drive_folder_id') ?? ''
const driveNamesInUploadOrder = () =>
  drive
    .filesIn(folderId())
    .sort((a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)))
    .map((f) => f.name)

async function advance(ms: number, uploads: DriveUploadService): Promise<void> {
  clock += ms
  await vi.advanceTimersByTimeAsync(ms)
  await uploads.whenIdle()
}

async function backupWithChange(scheduler: BackupScheduler, value: string) {
  new SettingRepository(db).set('test.veri', value)
  const result = await scheduler.run(BackupKind.HOURLY)
  if (result.status !== 'created') throw new Error(`yedek alınamadı: ${result.status}`)
  return result.record
}

describe('İnternet kesintisi', () => {
  it.each(['ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT'] as const)(
    '%s altında: yerel yedekler alınır, kuyruğa girer; bağlantı gelince en yeni önce gönderilir',
    async (code) => {
      const { scheduler, uploads } = setup()
      drive.offline = code

      const first = await backupWithChange(scheduler, 'a')
      await uploads.whenIdle()
      await advance(30 * 1000, uploads)
      const second = await backupWithChange(scheduler, 'b')
      await uploads.whenIdle()
      const third = await backupWithChange(scheduler, 'c')
      await uploads.whenIdle()

      // Uygulama ve yerel yedek etkilenmez: üç yerel yedek de başarılı, değişiklik bekliyor değil.
      const local = new BackupLogRepository(db).list(1, 50, BackupTarget.LOCAL).items
      expect(local.map((r) => r.status)).toEqual(['OK', 'OK', 'OK'])
      expect(scheduler.hasUnsavedChanges()).toBe(false)
      // Hepsi kuyrukta bekliyor; hata nedeni yalnızca genel kod.
      for (const r of [first, second, third]) {
        expect(queue().getByBackupLogId(r.id)).toMatchObject({
          status: 'PENDING',
          lastErrorCode: 'NETWORK'
        })
      }
      expect(drive.filesIn(folderId())).toHaveLength(0)

      // Bağlantı geri geldi: bir sonraki deneme zamanında kuyruk sırayla boşalır.
      drive.offline = null
      await advance(60 * MIN, uploads)
      expect(driveNamesInUploadOrder()).toEqual([third.fileName, second.fileName, first.fileName])
      expect(
        queue()
          .listAll()
          .every((q) => q.status === 'UPLOADED')
      ).toBe(true)
      expect(new BackupLogRepository(db).list(1, 50, BackupTarget.DRIVE).total).toBe(3)
      expect(scheduler.hasUnsavedChanges()).toBe(false)
    }
  )

  it('kesinti sürerken saatte birden sık denemez (üst sınırlı geri çekilme)', async () => {
    const { scheduler, uploads } = setup()
    drive.offline = 'ENOTFOUND'
    const record = await backupWithChange(scheduler, 'a')
    await uploads.whenIdle()
    for (let i = 0; i < 12; i++) await advance(30 * MIN, uploads)
    const item = queue().getByBackupLogId(record.id)
    // 6 saatte: 1, 2, 4, 8, 16, 32 dk, sonra saatte bir ≈ 10–11 deneme (her 30 dk değil).
    expect(item?.attempts).toBeGreaterThanOrEqual(9)
    expect(item?.attempts).toBeLessThanOrEqual(11)
    expect(item?.status).toBe('PENDING')
  })

  it('bilgisayar yeniden çevrimiçi olunca bekleme süresi beklenmeden gönderilir', async () => {
    const { scheduler, uploads } = setup({ isOnline: true })
    // Uzun bir kesinti: bir sonraki deneme 32 dk sonrasına ertelenmiş olsun.
    drive.offline = 'ENOTFOUND'
    online = false
    const record = await backupWithChange(scheduler, 'a')
    await uploads.whenIdle()
    for (let i = 0; i < 5; i++) {
      const next = Date.parse(queue().getByBackupLogId(record.id)?.nextAttemptAt ?? '')
      await advance(next - clock, uploads)
    }
    const waitUntil = Date.parse(queue().getByBackupLogId(record.id)?.nextAttemptAt ?? '')
    expect(waitUntil - clock).toBeGreaterThanOrEqual(30 * MIN)

    // Wi-Fi geri geldi: birkaç saniye içinde yüklenir.
    drive.offline = null
    online = true
    await advance(5000, uploads)
    await uploads.whenIdle()
    expect(queue().getByBackupLogId(record.id)?.status).toBe('UPLOADED')
  })

  it('yükleme yarıda kesilirse dosya yeniden gönderilir ama Drive’da çift kopya kalmaz', async () => {
    const { scheduler, uploads } = setup()
    drive.loseNextUploadResponse = true
    const record = await backupWithChange(scheduler, 'a')
    await uploads.whenIdle()
    // Dosya Drive'a ulaştı ama yanıt gelmedi: kayıt hâlâ bekliyor.
    expect(queue().getByBackupLogId(record.id)).toMatchObject({
      status: 'PENDING',
      lastErrorCode: 'NETWORK'
    })
    expect(drive.filesIn(folderId())).toHaveLength(1)

    await advance(MIN, uploads)
    expect(queue().getByBackupLogId(record.id)?.status).toBe('UPLOADED')
    expect(drive.filesIn(folderId())).toHaveLength(1)
    expect(queue().getByBackupLogId(record.id)?.driveFileId).toBe(drive.filesIn(folderId())[0]?.id)
  })

  it('içerik gönderimi sırasında bağlantı koparsa (Drive’da dosya oluşmaz) yeniden yüklenir', async () => {
    const { scheduler, uploads } = setup()
    let putCount = 0
    const real = drive.fetch
    drive.fetch = (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT' && putCount++ === 0) {
        return Promise.reject(
          Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
        )
      }
      return real(url, init)
    }
    // Yeni istemci yamalı fetch'i kullansın.
    const client = new DriveClient(auth, drive.fetch)
    const s = new DriveUploadService(db, {
      client,
      folders: new DriveFolderService(db, client),
      backupDir,
      appVersion: '0.1.0',
      isConnected: () => true,
      now: () => new Date(clock)
    })
    uploads.stop()
    const record = await backupWithChange(scheduler, 'a')
    s.enqueue(record)
    await s.whenIdle()
    expect(drive.filesIn(folderId())).toHaveLength(0)
    await advance(MIN, s)
    expect(drive.filesIn(folderId())).toHaveLength(1)
    expect(putCount).toBe(2)
  })

  it('Yedekleme listesi: yerel yedekte Drive durumu "bekliyor", gönderilince "gönderildi"', async () => {
    const { scheduler, uploads } = setup()
    const session = new SessionStore()
    session.start(1, 'elif')
    const query = new BackupQueryService(db, session, true)
    drive.offline = 'ENOTFOUND'
    await backupWithChange(scheduler, 'a')
    await uploads.whenIdle()
    const list = () => query.list({ target: 'all', page: 1, pageSize: 50 }).items
    expect(list()).toMatchObject([{ target: 'LOCAL', driveStatus: 'PENDING' }])

    drive.offline = null
    await advance(MIN, uploads)
    expect(list()).toMatchObject([
      { target: 'DRIVE', driveStatus: null },
      { target: 'LOCAL', driveStatus: 'UPLOADED' }
    ])
  })
})

describe('DriveClient zaman aşımı', () => {
  it('yanıt gelmeyen istek zaman aşımıyla kesilir ve ağ hatası sayılır', async () => {
    vi.useRealTimers()
    const hanging = (_url: string, init: RequestInit = {}): Promise<Response> =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason as Error)
        })
      })
    const client = new DriveClient(auth, hanging, { requestMs: 30 })
    const err = await client.findFolders('x').catch((e: unknown) => e)
    expect(err).toMatchObject({ reason: 'NETWORK', retryable: true })
  })

  it('içerik gönderiminin süresi dosya boyutuyla uzar (en az 2 dk)', () => {
    expect(uploadTimeoutMs(1000)).toBe(2 * MIN)
    expect(uploadTimeoutMs(60 * 1024 * 1024)).toBeGreaterThan(20 * MIN)
  })
})
