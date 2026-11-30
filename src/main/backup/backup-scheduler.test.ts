import type Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackupLogRecord } from '@shared/constants/backup'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from '../services/backup-service'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from './backup-scheduler'

let dir: string
let backupDir: string
let db: Database.Database
let minute = 0

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-scheduler-'))
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  minute = 0
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Her yedek farklı dakikaya düşsün diye saat ilerler. */
function service(target = backupDir): BackupService {
  return new BackupService(db, {
    backupDir: target,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
}

function markCleanShutdown(): void {
  new SettingRepository(db).set(CLEAN_SHUTDOWN_KEY, '1')
}

function writeSomething(value = 'x'): void {
  new SettingRepository(db).set('test.key', value)
}

function startScheduler(backups = service()): BackupScheduler {
  const scheduler = new BackupScheduler(db, backups)
  scheduler.start()
  return scheduler
}

describe('BackupScheduler değişiklik kontrolü', () => {
  it('önceki oturum temiz kapandıysa ve değişiklik yoksa yedek atlanır', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    try {
      expect(scheduler.hasUnsavedChanges()).toBe(false)
      expect(await scheduler.run('HOURLY')).toEqual({ status: 'skipped' })
      expect(existsBackups()).toBe(0)
    } finally {
      scheduler.stop()
    }
  })

  it('önceki oturum temiz kapanmadıysa (çökme, ilk kurulum) ilk kontrolde yedek alınır', async () => {
    const scheduler = startScheduler()
    try {
      expect(scheduler.hasUnsavedChanges()).toBe(true)
      expect((await scheduler.run('HOURLY')).status).toBe('created')
      expect(await scheduler.run('HOURLY')).toEqual({ status: 'skipped' })
    } finally {
      scheduler.stop()
    }
  })

  it('açılışta işaret "temiz değil" olarak sıfırlanır', () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    scheduler.stop()
    expect(new SettingRepository(db).get(CLEAN_SHUTDOWN_KEY)).toBe('0')
  })

  it('veri değişince yedek alınır, yedekten sonra değişiklik yoksa atlanır', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    try {
      writeSomething()
      expect(scheduler.hasUnsavedChanges()).toBe(true)
      const first = await scheduler.run('HOURLY')
      expect(first.status).toBe('created')
      // Yedeğin kendi BackupLog satırı değişiklik sayılmaz.
      expect(scheduler.hasUnsavedChanges()).toBe(false)
      expect(await scheduler.run('HOURLY')).toEqual({ status: 'skipped' })

      writeSomething('y')
      expect((await scheduler.run('HOURLY')).status).toBe('created')
      expect(existsBackups()).toBe(2)
    } finally {
      scheduler.stop()
    }
  })

  it('force ile değişiklik olmasa da yedek alınır', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    try {
      expect((await scheduler.run('MANUAL', { force: true })).status).toBe('created')
    } finally {
      scheduler.stop()
    }
  })

  it('yedek sürerken yapılan yazma bir sonraki yedeğe kalır', async () => {
    markCleanShutdown()
    const real = service()
    const backups = {
      createLocalBackup: async (kind: 'HOURLY'): Promise<BackupLogRecord> => {
        const pending = real.createLocalBackup(kind)
        writeSomething('yedek sırasında')
        return pending
      }
    } as unknown as BackupService
    const scheduler = startScheduler(backups)
    try {
      writeSomething()
      expect((await scheduler.run('HOURLY')).status).toBe('created')
      expect(scheduler.hasUnsavedChanges()).toBe(true)
    } finally {
      scheduler.stop()
    }
  })

  it('başarısız yedekten sonra değişiklik bekliyor kalır ve hata iletilir', async () => {
    markCleanShutdown()
    const blocked = join(dir, 'dosya-olan-yol')
    writeFileSync(blocked, 'klasör değil')
    const scheduler = startScheduler(service(blocked))
    try {
      writeSomething()
      await expect(scheduler.run('HOURLY')).rejects.toMatchObject({ code: 'BACKUP_FAILED' })
      expect(scheduler.hasUnsavedChanges()).toBe(true)
    } finally {
      scheduler.stop()
    }
  })

  it('bir yedek sürerken ikinci çağrı yeni yedek başlatmaz', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    try {
      writeSomething()
      const [a, b] = await Promise.all([
        scheduler.run('HOURLY'),
        scheduler.run('MANUAL', { force: true })
      ])
      expect(a.status).toBe('created')
      expect(b).toEqual({ status: 'busy' })
      expect(existsBackups()).toBe(1)
    } finally {
      scheduler.stop()
    }
  })
})

describe('BackupScheduler zamanlayıcı', () => {
  it('her aralıkta HOURLY yedeği dener, değişiklik yoksa yedek almaz', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    markCleanShutdown()
    const createLocalBackup = vi.fn(() => Promise.resolve({ id: 1 } as BackupLogRecord))
    const scheduler = new BackupScheduler(db, { createLocalBackup } as unknown as BackupService, {
      intervalMs: 1000
    })
    scheduler.start()
    try {
      await vi.advanceTimersByTimeAsync(1000)
      expect(createLocalBackup).not.toHaveBeenCalled()

      writeSomething()
      await vi.advanceTimersByTimeAsync(1000)
      expect(createLocalBackup).toHaveBeenCalledTimes(1)
      expect(createLocalBackup).toHaveBeenCalledWith('HOURLY')
    } finally {
      scheduler.stop()
    }
    writeSomething('z')
    await vi.advanceTimersByTimeAsync(5000)
    expect(createLocalBackup).toHaveBeenCalledTimes(1)
  })

  it('zamanlayıcıdaki yedek hatası yakalanır, sonraki aralıkta yeniden denenir', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    markCleanShutdown()
    const createLocalBackup = vi
      .fn()
      .mockRejectedValueOnce(new Error('disk'))
      .mockResolvedValue({ id: 2 })
    const scheduler = new BackupScheduler(db, { createLocalBackup } as unknown as BackupService, {
      intervalMs: 1000
    })
    scheduler.start()
    try {
      writeSomething()
      await vi.advanceTimersByTimeAsync(1000)
      await vi.advanceTimersByTimeAsync(1000)
      expect(createLocalBackup).toHaveBeenCalledTimes(2)
    } finally {
      scheduler.stop()
    }
  })
})

function existsBackups(): number {
  try {
    return readdirSync(backupDir).filter((f) => f.endsWith('.db.gz')).length
  } catch {
    return 0
  }
}
