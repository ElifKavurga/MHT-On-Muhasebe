import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type BackupKind, BackupTarget } from '@shared/constants/backup'
import { backupBaseName } from '../backup/backup-engine'
import { DEFAULT_RETENTION } from '../backup/retention'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { DriveClient, type DriveAuth } from '../google/drive-client'
import { FakeDrive } from '../google/fake-drive'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveFolderService } from './drive-folder-service'
import { DriveRetentionService, backupTimeFromName } from './drive-retention-service'

const NOW = new Date(2026, 10, 30, 12, 0)
const DAY = 24 * 60 * 60 * 1000

let db: Database.Database
let drive: FakeDrive
let auth: DriveAuth
let folderId: string
let seq: number

beforeEach(async () => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  drive = new FakeDrive()
  auth = { getAccessToken: () => Promise.resolve('ERISIM'), invalidateAccessToken: vi.fn() }
  folderId = await folders().ensureFolder()
  seq = 0
})
afterEach(() => {
  db.close()
})

function folders(): DriveFolderService {
  return new DriveFolderService(db, new DriveClient(auth, drive.fetch))
}

function service(log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }): DriveRetentionService {
  return new DriveRetentionService(db, {
    client: new DriveClient(auth, drive.fetch),
    folders: folders(),
    policy: () => DEFAULT_RETENTION,
    now: () => NOW,
    log
  })
}

/** Uygulamanın yüklediği gibi bir yedek dosyası (ad, sha256 ve tür özellikleri). */
function backup(daysAgo: number, kind: BackupKind = 'HOURLY', over: { parents?: string[] } = {}) {
  const at = new Date(NOW.getTime() - daysAgo * DAY)
  seq++
  return drive.addFile({
    name: `${backupBaseName(at, '0.1.0')}.db.gz`,
    parents: over.parents ?? [folderId],
    appProperties: { sha256: seq.toString(16).padStart(64, '0'), kind, appVersion: '0.1.0' }
  })
}

const trashedIds = () => [...drive.files.values()].filter((f) => f.trashed).map((f) => f.id)

describe('backupTimeFromName', () => {
  it('addaki yerel zamanı okur, geçersizde null', () => {
    expect(backupTimeFromName('mht-20261130-0905-0.1.0.db.gz')).toEqual(
      new Date(2026, 10, 30, 9, 5)
    )
    expect(backupTimeFromName('mht-20261131-0905-0.1.0.db.gz')).toBeNull()
    expect(backupTimeFromName('yedek.db.gz')).toBeNull()
  })
})

describe('DriveRetentionService', () => {
  it('yereldeki kuralı uygular: 7 gün hepsi, 8 haftaya kadar haftada bir, daha eskiler çöpe', async () => {
    const recent = [backup(0.1), backup(1), backup(6)]
    // 30 Kasım 2026 pazartesi: 13 ve 14 gün önce aynı haftaya (16 Kasım pazartesi) düşer.
    const sameWeekNewer = backup(13)
    const sameWeekOlder = backup(14)
    const tooOld = [backup(70), backup(100)]

    expect(await service().apply()).toEqual({ trashed: 3 })
    expect(trashedIds().sort()).toEqual([sameWeekOlder.id, ...tooOld.map((f) => f.id)].sort())
    for (const f of [...recent, sameWeekNewer]) expect(drive.files.get(f.id)?.trashed).toBe(false)
  })

  it('MANUAL hiç silinmez; PRE_RESTORE’dan en yeni 5 kalır', async () => {
    const manual = backup(300, 'MANUAL')
    const pre = [1, 2, 3, 4, 5, 6, 7].map((d) => backup(d, 'PRE_RESTORE'))
    await service().apply()
    expect(drive.files.get(manual.id)?.trashed).toBe(false)
    expect(trashedIds().sort()).toEqual([pre[5]?.id, pre[6]?.id].sort())
  })

  it('kalıcı silmez: dosya Drive’da çöpte durur', async () => {
    backup(0.1)
    const old = backup(100)
    await service().apply()
    expect(drive.files.get(old.id)).toMatchObject({ trashed: true })
    expect(drive.requests.some((r) => r.method === 'DELETE')).toBe(false)
  })

  it('yabancı dosyalara dokunmaz (ad kalıbı, özellikler, başka klasör)', async () => {
    backup(0.1)
    const old = new Date(NOW.getTime() - 100 * DAY)
    const name = `${backupBaseName(old, '0.1.0')}.db.gz`
    const noProps = drive.addFile({ name, parents: [folderId] })
    const badKind = drive.addFile({
      name,
      parents: [folderId],
      appProperties: { sha256: 'a'.repeat(64), kind: 'BASKA' }
    })
    const otherName = drive.addFile({
      name: 'muhasebe-yedegim.db.gz',
      parents: [folderId],
      appProperties: { sha256: 'b'.repeat(64), kind: 'HOURLY' }
    })
    const otherFolder = backup(100, 'HOURLY', { parents: ['baska-klasor'] })

    expect(await service().apply()).toEqual({ trashed: 0 })
    for (const f of [noProps, badKind, otherName, otherFolder]) {
      expect(drive.files.get(f.id)?.trashed).toBe(false)
    }
  })

  it('en yeni otomatik yedek, yaşı ne olursa olsun kalır', async () => {
    const only = backup(200)
    expect(await service().apply()).toEqual({ trashed: 0 })
    expect(drive.files.get(only.id)?.trashed).toBe(false)
  })

  it('çok sayfalı listede de tüm dosyalar değerlendirilir', async () => {
    backup(0.1)
    for (let i = 0; i < 205; i++) backup(100 + i / 100)
    expect(await service().apply()).toEqual({ trashed: 205 })
    expect(drive.requests.filter((r) => r.url.includes('pageToken=')).length).toBeGreaterThan(0)
  })

  it('BackupLog’daki DRIVE satırı silinmez, pruned_at ile işaretlenir', async () => {
    const old = backup(100)
    backup(0.1)
    const repo = new BackupLogRepository(db)
    const row = repo.insert({
      kind: 'HOURLY',
      target: BackupTarget.DRIVE,
      status: 'OK',
      fileName: old.name,
      sizeBytes: 10,
      sha256: old.appProperties?.['sha256'] ?? '',
      errorCode: null,
      appVersion: '0.1.0',
      createdAt: '2026-08-22T09:00:00.000Z'
    })
    await service().apply()
    expect(repo.getById(row.id)?.prunedAt).toBe(NOW.toISOString())
  })

  it('liste alınamazsa hata fırlatmaz, hiçbir şey silmez', async () => {
    backup(100)
    backup(0.1)
    drive.failNext = ['network']
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
    // Klasör kimliği kayıtlı; ilk istek (klasör kontrolü) ağ hatası verir.
    expect(await service(log).apply()).toEqual({ trashed: 0 })
    expect(trashedIds()).toEqual([])
    expect(log.warn).toHaveBeenCalled()
  })

  it('bir dosya çöpe taşınamazsa diğerlerine devam eder', async () => {
    backup(0.1)
    const a = backup(100)
    const b = backup(200)
    const real = drive.fetch
    let failed = false
    const flaky = (url: string, init: RequestInit = {}): Promise<Response> => {
      if (init.method === 'PATCH' && !failed) {
        failed = true
        return Promise.resolve(Response.json({ error: { code: 500 } }, { status: 500 }))
      }
      return real(url, init)
    }
    const s = new DriveRetentionService(db, {
      client: new DriveClient(auth, flaky),
      folders: folders(),
      policy: () => DEFAULT_RETENTION,
      now: () => NOW
    })
    expect(await s.apply()).toEqual({ trashed: 1 })
    expect(trashedIds()).toHaveLength(1)
    expect([a.id, b.id]).toContain(trashedIds()[0])
  })

  it('aynı anda gelen çağrılar tek temizlik yapar', async () => {
    backup(0.1)
    backup(100)
    const s = service()
    const [x, y] = await Promise.all([s.apply(), s.apply()])
    expect(x).toBe(y)
    expect(drive.requests.filter((r) => r.method === 'PATCH')).toHaveLength(1)
  })
})
