import type Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { sha256File } from '../backup/backup-engine'
import { openDatabase } from '../db/open-database'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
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
