import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from '../backup/backup-scheduler'
import { completePendingRestore } from '../backup/restore-complete'
import { markerPath, readRestoreMarker } from '../backup/restore-swap'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { AppError } from '../errors/app-error'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'
import {
  type DatabaseHandle,
  RESTORE_BUSY_MESSAGE,
  RESTORE_SWAP_FAILED_MESSAGE,
  RestoreService
} from './restore-service'

/**
 * S5-A3.3: geri yükleme akışı gerçek dosyalarla. Yeniden başlatma sahte (relaunch çağrısı sayılır);
 * "yeniden açılış" testte veritabanını aynı yoldan tekrar açıp `completePendingRestore` çalıştırarak yapılır.
 */

const SCHEMA_VERSION = Math.max(...loadMigrations().map((m) => m.version))

let dir: string
let dbPath: string
let backupDir: string
let db: Database.Database
let session: SessionStore
let backups: BackupService
let scheduler: BackupScheduler
let handle: DatabaseHandle
let relaunch: ReturnType<typeof vi.fn<() => void>>

function closeDb(): void {
  db.close()
  closed = true
}
let closed: boolean
let minute = 0

function open(): void {
  db = openDatabase(dbPath, loadMigrations())
  closed = false
  backups = new BackupService(db, {
    backupDir,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  scheduler = new BackupScheduler(db, backups)
  scheduler.start()
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-restore-flow-'))
  dbPath = join(dir, 'mht_local.db')
  backupDir = join(dir, 'Yedekler')
  open()
  new SettingRepository(db).set(CLEAN_SHUTDOWN_KEY, '1')
  session = new SessionStore()
  session.start(1, 'elif')
  relaunch = vi.fn<() => void>()
  handle = { dbPath, close: closeDb, relaunch }
})

afterEach(() => {
  scheduler.stop()
  if (!closed) db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(database: DatabaseHandle = handle): RestoreService {
  return new RestoreService(db, session, backups, () => Promise.resolve(null), {
    appSchemaVersion: SCHEMA_VERSION,
    scheduler,
    database
  })
}

const customers = (d: Database.Database): string[] =>
  d.prepare('SELECT name FROM AccountParty ORDER BY id').pluck().all() as string[]

function addCustomer(name: string): void {
  db.prepare("INSERT INTO AccountParty (name, type) VALUES (?, 'CUSTOMER')").run(name)
}

/** Yeniden açılış: aynı dosyayı açar, migration'ları ve bekleyen geri yüklemeyi tamamlar. */
function reopenAfterRelaunch(): Database.Database {
  const reopened = openDatabase(dbPath, loadMigrations())
  completePendingRestore(reopened, dbPath)
  return reopened
}

describe('geri yükleme akışı', () => {
  it('önce mevcut veri yedeklenir, dosya değişir, uygulama yeniden başlar; açılışta veri yedektekiyle aynı', async () => {
    addCustomer('Yedekteki müşteri')
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    addCustomer('Yedekten sonra eklenen')

    const result = await service().restore({ source: 'backup', backupId: run.record.id })

    expect(result).toEqual({ status: 'restarting' })
    expect(relaunch).toHaveBeenCalledTimes(1)
    expect(closed).toBe(true)
    // PRE_RESTORE yedeği alınmış ve işaret dosyasında kayıtlı.
    const marker = readRestoreMarker(dbPath)
    if (marker === null || marker === 'invalid') throw new Error('işaret yok')
    const pre = marker.backupLog.find((r) => r.kind === 'PRE_RESTORE')
    expect(pre?.status).toBe('OK')
    expect(readdirSync(backupDir)).toContain(pre?.fileName)
    // Geçici ve kenara alınmış dosya kalmadı; WAL/SHM eski dosyadan gelmiyor.
    expect(readdirSync(dir).filter((f) => f.includes('before-restore'))).toEqual([])
    expect(readdirSync(dir).filter((f) => f.startsWith('.restore-'))).toEqual([])

    const reopened = reopenAfterRelaunch()
    try {
      expect(customers(reopened)).toEqual(['Yedekteki müşteri'])
      const kinds = reopened.prepare('SELECT kind FROM BackupLog ORDER BY id').pluck().all()
      expect(kinds).toEqual(['HOURLY', 'PRE_RESTORE'])
      expect(reopened.prepare('SELECT action FROM AuditLog').pluck().all()).toContain(
        'BACKUP_RESTORE'
      )
      expect(existsSync(markerPath(dbPath))).toBe(false)
    } finally {
      reopened.close()
    }
  })

  it('PRE_RESTORE yedeği ile geri yüklemeden önceki veri de kurtarılabilir', async () => {
    addCustomer('İlk')
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    addCustomer('Sonra eklenen')
    await service().restore({ source: 'backup', backupId: run.record.id })

    const marker = readRestoreMarker(dbPath)
    if (marker === null || marker === 'invalid') throw new Error('işaret yok')
    const pre = marker.backupLog.find((r) => r.kind === 'PRE_RESTORE')
    const preCopy = join(dir, 'pre.db')
    const { gunzipSync } = await import('node:zlib')
    const { readFileSync } = await import('node:fs')
    writeFileSync(preCopy, gunzipSync(readFileSync(join(backupDir, pre?.fileName as string))))
    const d = new Database(preCopy, { readonly: true })
    try {
      expect(customers(d)).toEqual(['İlk', 'Sonra eklenen'])
    } finally {
      d.close()
    }
  })

  it('bozuk yedekte hiçbir şey değişmez: PRE_RESTORE alınmaz, bağlantı açık kalır', async () => {
    addCustomer('Mevcut')
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    writeFileSync(join(backupDir, run.record.fileName as string), 'bozuk')

    await expect(
      service().restore({ source: 'backup', backupId: run.record.id })
    ).rejects.toMatchObject({ code: AppErrorCode.BACKUP_INVALID })

    expect(closed).toBe(false)
    expect(relaunch).not.toHaveBeenCalled()
    expect(customers(db)).toEqual(['Mevcut'])
    expect(
      db.prepare("SELECT COUNT(*) FROM BackupLog WHERE kind = 'PRE_RESTORE'").pluck().get()
    ).toBe(0)
    expect(readRestoreMarker(dbPath)).toBeNull()
    // Zamanlayıcı çalışmaya devam eder.
    expect((await scheduler.run('MANUAL', { force: true })).status).toBe('created')
  })

  it('mevcut veri yedeklenemezse geri yükleme yapılmaz', async () => {
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    // Yedek klasörünü engelle: PRE_RESTORE yazılamasın, ama kaynak dosya okunabilsin.
    const source = join(dir, 'kaynak.db.gz')
    const { copyFileSync } = await import('node:fs')
    copyFileSync(join(backupDir, run.record.fileName as string), source)
    rmSync(backupDir, { recursive: true, force: true })
    writeFileSync(backupDir, 'klasör değil')
    const s = new RestoreService(db, session, backups, () => Promise.resolve(source), {
      appSchemaVersion: SCHEMA_VERSION,
      scheduler,
      database: handle
    })
    const picked = await s.pickFile()
    if (picked.status !== 'picked') throw new Error('seçilmedi')

    const err = await s.restore({ source: 'file', token: picked.token }).catch((e: unknown) => e)
    expect(err).toMatchObject({ code: AppErrorCode.BACKUP_FAILED })
    expect((err as Error).message).toMatch(/^Geri yükleme yapılmadı/)
    expect(closed).toBe(false)
    expect(relaunch).not.toHaveBeenCalled()
  })

  it('dosya değiştirilemezse eski veri korunur, işaret silinir, yine de yeniden başlatılır', async () => {
    addCustomer('Korunan')
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    // Bağlantı kapandıktan sonra doğrulanmış geçici dosya kaybolursa (ör. disk hatası) taşıma başarısız olur.
    const failing: DatabaseHandle = {
      dbPath,
      close: () => {
        closeDb()
        for (const f of readdirSync(dir).filter((n) => n.startsWith('.restore-'))) {
          rmSync(join(dir, f))
        }
      },
      relaunch
    }

    await expect(
      service(failing).restore({ source: 'backup', backupId: run.record.id })
    ).rejects.toMatchObject({ message: RESTORE_SWAP_FAILED_MESSAGE })

    expect(relaunch).toHaveBeenCalledTimes(1)
    expect(readRestoreMarker(dbPath)).toBeNull()
    expect(readdirSync(dir).filter((f) => f.includes('before-restore'))).toEqual([])
    const reopened = openDatabase(dbPath, loadMigrations())
    try {
      expect(customers(reopened)).toEqual(['Korunan'])
    } finally {
      reopened.close()
    }
  })

  it('geri yükleme sürerken ikinci istek reddedilir; sonra zamanlayıcı yedek almaz', async () => {
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    const s = service()
    const first = s.restore({ source: 'backup', backupId: run.record.id })
    await expect(s.restore({ source: 'backup', backupId: run.record.id })).rejects.toMatchObject({
      code: AppErrorCode.BUSINESS_RULE
    })
    await first
    expect(await scheduler.run('MANUAL', { force: true })).toEqual({ status: 'busy' })
    expect(await scheduler.shutdown()).toBe('skipped')
  })
})

describe('geri yükleme: yazılamayan disk (S9-A4.3)', () => {
  async function prepare(): Promise<number> {
    addCustomer('Yedekteki müşteri')
    const run = await scheduler.run('HOURLY', { force: true })
    if (run.status !== 'created') throw new Error('yedek alınmadı')
    addCustomer('Yedekten sonra eklenen')
    return run.record.id
  }

  function expectUntouched(): void {
    expect(closed).toBe(false)
    expect(relaunch).not.toHaveBeenCalled()
    expect(readRestoreMarker(dbPath)).toBeNull()
    expect(customers(db)).toEqual(['Yedekteki müşteri', 'Yedekten sonra eklenen'])
    expect(readdirSync(dir).filter((f) => f.startsWith('.restore-'))).toEqual([])
  }

  const restore = (backupId: number) => service().restore({ source: 'backup', backupId })

  it('mevcut veri yedeklenemezse geri yükleme yapılmaz ve neden söylenir', async () => {
    const id = await prepare()
    vi.spyOn(backups, 'createLocalBackup').mockRejectedValueOnce(
      new AppError(AppErrorCode.BACKUP_FAILED, 'Yedek alınamadı: diskte yer yok.')
    )
    await expect(restore(id)).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_FAILED,
      message:
        'Geri yükleme yapılmadı, çünkü mevcut veri yedeklenemedi. Yedek alınamadı: diskte yer yok.'
    })
    expectUntouched()
  })

  it('o sırada başka yedek sürüyorsa geri yükleme başlamaz', async () => {
    const id = await prepare()
    vi.spyOn(scheduler, 'run').mockResolvedValueOnce({ status: 'busy' })
    await expect(restore(id)).rejects.toMatchObject({ message: RESTORE_BUSY_MESSAGE })
    expectUntouched()
  })

  it('geri yükleme bilgisi yazılamazsa veritabanına dokunulmaz', async () => {
    const id = await prepare()
    mkdirSync(join(dir, 'restore-pending.json.tmp'))
    await expect(restore(id)).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_FAILED,
      message: expect.stringContaining('veri klasörüne yazılamıyor') as string
    })
    expectUntouched()
  })
})
