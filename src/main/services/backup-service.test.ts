import type Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BACKUP_RETENTION_DAYS_KEY, BACKUP_RETENTION_WEEKS_KEY } from '@shared/constants/backup'
import { AppErrorCode } from '@shared/constants/error-codes'
import { sha256File } from '../backup/backup-engine'
import { openDatabase } from '../db/open-database'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { SettingRepository } from '../repositories/setting-repository'
import { BackupService } from './backup-service'

let dir: string
let db: Database.Database
let clock: Date

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-service-'))
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  clock = new Date(2026, 10, 30, 9, 5)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(backupDir = join(dir, 'Yedekler')): BackupService {
  return new BackupService(db, { backupDir, appVersion: '0.1.0', now: () => clock })
}

describe('BackupService.createLocalBackup', () => {
  it("başarılı yedeği BackupLog'a dosya adı, boyut ve sağlama toplamıyla yazar", async () => {
    const backupDir = join(dir, 'Yedekler')
    const record = await service(backupDir).createLocalBackup('MANUAL')

    expect(record).toMatchObject({
      kind: 'MANUAL',
      target: 'LOCAL',
      status: 'OK',
      fileName: 'mht-20261130-0905-0.1.0.db.gz',
      errorCode: null,
      appVersion: '0.1.0',
      createdAt: clock.toISOString()
    })
    const filePath = join(backupDir, record.fileName as string)
    expect(record.sha256).toBe(await sha256File(filePath))
    expect(record.sizeBytes).toBe(readFileSync(filePath).length)
  })

  it('başarısız yedekte FAILED kaydı yazar ve hatayı iletir', async () => {
    const blocked = join(dir, 'dosya-olan-yol')
    writeFileSync(blocked, 'klasör değil')

    const error = await service(blocked)
      .createLocalBackup('HOURLY')
      .catch((err: unknown) => err)

    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(AppErrorCode.BACKUP_FAILED)
    const { items, total } = service().list()
    expect(total).toBe(1)
    expect(items[0]).toMatchObject({
      kind: 'HOURLY',
      target: 'LOCAL',
      status: 'FAILED',
      fileName: null,
      sizeBytes: null,
      sha256: null
    })
    expect(['NO_ACCESS', 'UNKNOWN']).toContain(items[0]?.errorCode)
  })

  it('liste en yeni yedeği önce verir ve sayfalanır', async () => {
    const s = service()
    await s.createLocalBackup('HOURLY')
    clock = new Date(2026, 10, 30, 10, 5)
    await s.createLocalBackup('MANUAL')
    clock = new Date(2026, 10, 30, 11, 5)
    await s.createLocalBackup('SHUTDOWN')

    const first = s.list(1, 2)
    expect(first.total).toBe(3)
    expect(first.items.map((r) => r.kind)).toEqual(['SHUTDOWN', 'MANUAL'])
    expect(s.list(2, 2).items.map((r) => r.kind)).toEqual(['HOURLY'])
  })
})

describe('BackupService.applyRetention', () => {
  const backupDir = (): string => join(dir, 'Yedekler')
  const DAY = 24 * 60 * 60 * 1000
  const NOW = new Date(2026, 10, 30, 12, 0)

  /** NOW'dan `days` gün önce yedek alır. */
  async function backupAt(days: number, kind: 'HOURLY' | 'MANUAL' | 'SHUTDOWN' = 'HOURLY') {
    clock = new Date(NOW.getTime() - days * DAY)
    return service().createLocalBackup(kind)
  }

  it('kurala göre eski dosyaları siler, BackupLog satırını silmeden işaretler', async () => {
    const veryOld = await backupAt(70)
    const oldManual = await backupAt(100, 'MANUAL')
    const weekOlder = await backupAt(10)
    const weekNewest = await backupAt(8, 'SHUTDOWN')
    const recent = await backupAt(1)
    clock = NOW

    expect(service().applyRetention()).toEqual({ removed: 2 })

    expect(readdirSync(backupDir()).sort()).toEqual(
      [oldManual, weekNewest, recent].map((r) => r.fileName).sort()
    )
    const { items, total } = service().list()
    expect(total).toBe(5)
    const pruned = items.filter((r) => r.prunedAt !== null).map((r) => r.id)
    expect(pruned.sort()).toEqual([veryOld.id, weekOlder.id].sort())
    expect(items.find((r) => r.id === veryOld.id)?.prunedAt).toBe(NOW.toISOString())
  })

  it('ikinci çalıştırmada silinecek bir şey kalmaz', async () => {
    await backupAt(70)
    await backupAt(1)
    clock = NOW
    expect(service().applyRetention()).toEqual({ removed: 1 })
    expect(service().applyRetention()).toEqual({ removed: 0 })
  })

  it('kullanıcının elle sildiği dosya da işaretlenir, hata vermez', async () => {
    const old = await backupAt(70)
    await backupAt(1)
    rmSync(join(backupDir(), old.fileName as string))
    clock = NOW
    expect(service().applyRetention()).toEqual({ removed: 1 })
  })

  it('Yedekler klasöründeki başka dosyalara ve başarısız kayıtlara dokunmaz', async () => {
    await backupAt(70)
    await backupAt(1)
    writeFileSync(join(backupDir(), 'notlar.txt'), 'x')
    clock = NOW
    service().applyRetention()
    expect(readdirSync(backupDir())).toContain('notlar.txt')
  })

  it('ayarlardaki saklama süresi kullanılır, geçersiz ayarda varsayılana döner', async () => {
    const settings = new SettingRepository(db)
    settings.set(BACKUP_RETENTION_DAYS_KEY, '2')
    settings.set(BACKUP_RETENTION_WEEKS_KEY, '0')
    expect(service().retentionPolicy()).toMatchObject({ keepAllDays: 2, keepWeeklyWeeks: 0 })

    await backupAt(5)
    await backupAt(1)
    clock = NOW
    expect(service().applyRetention()).toEqual({ removed: 1 })

    settings.set(BACKUP_RETENTION_DAYS_KEY, 'çok')
    expect(service().retentionPolicy().keepAllDays).toBe(7)
  })
})
