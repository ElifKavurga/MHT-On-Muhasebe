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
const noRetention = (): { removed: number } => ({ removed: 0 })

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
      },
      applyRetention: noRetention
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

describe('BackupScheduler yedek sonrası dinleyiciler', () => {
  it('dinleyici her yedekten sonra çağrılır; yazmaları (iç içe hariç tutma dahil) değişiklik sayılmaz', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    try {
      const seen: string[] = []
      scheduler.addCreatedListener((record) => {
        seen.push(record.kind)
        scheduler.excludeFromChanges(() => {
          new SettingRepository(db).set('test.listener', record.fileName ?? '')
        })
      })
      writeSomething()
      expect((await scheduler.run('HOURLY')).status).toBe('created')
      expect(seen).toEqual(['HOURLY'])
      expect(scheduler.hasUnsavedChanges()).toBe(false)
      // Hariç tutulmayan gerçek yazma hâlâ değişiklik sayılır (taban fazla düşülmedi).
      writeSomething('y')
      expect(scheduler.hasUnsavedChanges()).toBe(true)
    } finally {
      scheduler.stop()
    }
  })

  it('dinleyici hatası yedeği başarısız saymaz', async () => {
    const scheduler = startScheduler()
    try {
      scheduler.addCreatedListener(() => {
        throw new Error('kuyruk hatası')
      })
      expect((await scheduler.run('HOURLY', { force: true })).status).toBe('created')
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
    const scheduler = new BackupScheduler(
      db,
      { createLocalBackup, applyRetention: noRetention } as unknown as BackupService,
      {
        intervalMs: 1000
      }
    )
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
    const scheduler = new BackupScheduler(
      db,
      { createLocalBackup, applyRetention: noRetention } as unknown as BackupService,
      {
        intervalMs: 1000
      }
    )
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

describe('BackupScheduler saklama temizliği', () => {
  it('her yedekten sonra eski yedekler silinir; temizlik değişiklik sayılmaz', async () => {
    const now = new Date(2026, 10, 30, 12, 0)
    let clock = new Date(now.getTime() - 70 * 24 * 60 * 60 * 1000)
    const backups = new BackupService(db, { backupDir, appVersion: '0.1.0', now: () => clock })
    await backups.createLocalBackup('HOURLY')
    clock = now

    markCleanShutdown()
    const scheduler = startScheduler(backups)
    try {
      writeSomething()
      expect((await scheduler.run('HOURLY')).status).toBe('created')
      expect(existsBackups()).toBe(1)
      expect(backups.list().items.filter((r) => r.prunedAt !== null)).toHaveLength(1)
      expect(scheduler.hasUnsavedChanges()).toBe(false)
      expect(await scheduler.run('HOURLY')).toEqual({ status: 'skipped' })
    } finally {
      scheduler.stop()
    }
  })
})

describe('BackupScheduler kapanış', () => {
  const marker = (): string | null => new SettingRepository(db).get(CLEAN_SHUTDOWN_KEY)

  it('veri değiştiyse SHUTDOWN yedeği alır ve temiz kapanış işaretini yazar', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    writeSomething()
    expect(await scheduler.shutdown()).toBe('created')
    expect(marker()).toBe('1')
    const { items } = service().list()
    expect(items[0]).toMatchObject({ kind: 'SHUTDOWN', status: 'OK' })
  })

  it('değişiklik yoksa yedek almaz, yine de temiz kapanış işaretini yazar', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    expect(await scheduler.shutdown()).toBe('skipped')
    expect(marker()).toBe('1')
    expect(existsBackups()).toBe(0)
  })

  it('yedek başarısızsa hata fırlatmaz, işareti yazmaz; sonraki açılışta yedek bekliyor görünür', async () => {
    markCleanShutdown()
    const blocked = join(dir, 'dosya-olan-yol')
    writeFileSync(blocked, 'klasör değil')
    const scheduler = startScheduler(service(blocked))
    writeSomething()
    expect(await scheduler.shutdown()).toBe('failed')
    expect(marker()).toBe('0')

    const next = startScheduler()
    next.stop()
    expect(next.hasUnsavedChanges()).toBe(true)
  })

  it('süre aşılırsa beklemeden döner ve işareti yazmaz', async () => {
    markCleanShutdown()
    const backups = {
      createLocalBackup: () => new Promise<BackupLogRecord>(() => undefined),
      applyRetention: noRetention
    } as unknown as BackupService
    const scheduler = startScheduler(backups)
    writeSomething()
    expect(await scheduler.shutdown(20)).toBe('timeout')
    expect(marker()).toBe('0')
  })

  it('süren saatlik yedeği bekler, sonra kalan değişiklik için kapanış yedeği alır', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    writeSomething()
    const hourly = scheduler.run('HOURLY')
    writeSomething('saatlik sırasında')
    const result = await scheduler.shutdown()
    expect((await hourly).status).toBe('created')
    expect(result).toBe('created')
    expect(
      service()
        .list()
        .items.map((r) => r.kind)
    ).toEqual(['SHUTDOWN', 'HOURLY'])
    expect(marker()).toBe('1')
  })

  it('kapanıştan sonra zamanlayıcı ve yeni yedek çalışmaz; ikinci çağrı aynı sonucu verir', async () => {
    markCleanShutdown()
    const scheduler = startScheduler()
    writeSomething()
    const first = scheduler.shutdown()
    expect(scheduler.shutdown()).toBe(first)
    await first
    writeSomething('kapanıştan sonra')
    expect(await scheduler.run('MANUAL', { force: true })).toEqual({ status: 'busy' })
    expect(existsBackups()).toBe(1)
  })
})

function existsBackups(): number {
  try {
    return readdirSync(backupDir).filter((f) => f.endsWith('.db.gz')).length
  } catch {
    return 0
  }
}
