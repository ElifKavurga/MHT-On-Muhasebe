import type Database from 'better-sqlite3'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { BackupLogRecord } from '@shared/constants/backup'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import { completePendingRestore } from './restore-complete'
import { markerPath, writeRestoreMarker } from './restore-swap'

let dir: string
let dbPath: string
let db: Database.Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-restore-complete-'))
  dbPath = join(dir, 'mht_local.db')
  db = openDatabase(dbPath, loadMigrations())
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function row(id: number, over: Partial<BackupLogRecord> = {}): BackupLogRecord {
  return {
    id,
    kind: 'HOURLY',
    target: 'LOCAL',
    status: 'OK',
    fileName: `mht-20261130-${String(1000 + id)}-0.1.0.db.gz`,
    sizeBytes: 100,
    sha256: String(id).padStart(64, '0'),
    errorCode: null,
    appVersion: '0.1.0',
    createdAt: `2026-11-30T0${String(id)}:00:00.000Z`,
    prunedAt: null,
    ...over
  }
}

describe('completePendingRestore', () => {
  it('bu açılışta alınan güncelleme öncesi yedeğin kaydını korur', () => {
    const repo = new BackupLogRepository(db)
    repo.insertWithId(
      row(3, {
        kind: 'MANUAL',
        fileName: 'mht-20261130-1001-1.0.0-guncelleme-oncesi.db.gz',
        createdAt: '2026-11-30T10:01:00.000Z'
      })
    )
    writeRestoreMarker(dbPath, {
      version: 1,
      restoredAt: '2026-11-30T10:00:00.000Z',
      userId: null,
      source: { sha256: 'b'.repeat(64), kind: null, checksumKnown: false },
      backupLog: [row(3)]
    })
    expect(completePendingRestore(db, dbPath)).toBe('completed')
    expect(repo.listAll().map((r) => r.fileName)).toEqual([
      row(3).fileName,
      'mht-20261130-1001-1.0.0-guncelleme-oncesi.db.gz'
    ])
  })

  it('Drive kuyruğunu da aktarır; geri yüklenen yedekteki eski kuyruk silinir', () => {
    const repo = new BackupLogRepository(db)
    const queue = new DriveUploadQueueRepository(db)
    repo.insertWithId(row(1))
    queue.enqueue(1, '2026-11-30T00:00:00.000Z')
    const item = {
      id: 7,
      backupLogId: 2,
      status: 'UPLOADED' as const,
      attempts: 1,
      nextAttemptAt: '2026-11-30T02:00:00.000Z',
      lastErrorCode: null,
      driveFileId: 'drive-2',
      createdAt: '2026-11-30T02:00:00.000Z',
      updatedAt: '2026-11-30T02:00:00.000Z'
    }
    writeRestoreMarker(dbPath, {
      version: 1,
      restoredAt: '2026-11-30T10:00:00.000Z',
      userId: 1,
      source: { sha256: 'b'.repeat(64), kind: null, checksumKnown: false },
      backupLog: [row(1), row(2)],
      driveQueue: [item]
    })
    expect(completePendingRestore(db, dbPath)).toBe('completed')
    expect(queue.listAll()).toEqual([item])
  })

  it('eski işaret dosyasında (kuyruk alanı yok) kuyruk boşalır', () => {
    const repo = new BackupLogRepository(db)
    repo.insertWithId(row(1))
    new DriveUploadQueueRepository(db).enqueue(1, '2026-11-30T00:00:00.000Z')
    writeRestoreMarker(dbPath, {
      version: 1,
      restoredAt: '2026-11-30T10:00:00.000Z',
      userId: 1,
      source: { sha256: 'b'.repeat(64), kind: null, checksumKnown: false },
      backupLog: [row(1)]
    })
    expect(completePendingRestore(db, dbPath)).toBe('completed')
    expect(new DriveUploadQueueRepository(db).listAll()).toEqual([])
  })

  it('işaret yoksa hiçbir şey yapmaz', () => {
    expect(completePendingRestore(db, dbPath)).toBe('none')
  })

  it('yedek kaydını aktarır (eski kayıtlar silinir), denetim kaydı yazar, işareti siler', () => {
    const repo = new BackupLogRepository(db)
    // Geri yüklenen yedekteki eski kayıt: artık var olmayan bir dosyayı gösteriyor.
    repo.insertWithId(row(1, { fileName: 'mht-eski-0.1.0.db.gz' }))
    db.prepare(
      "INSERT INTO User (id, username, password_hash, created_at) VALUES (1, 'elif', 'x', 'x')"
    ).run()
    const current = [row(1), row(2, { kind: 'PRE_RESTORE' }), row(3, { target: 'FOLDER' })]
    writeRestoreMarker(dbPath, {
      version: 1,
      restoredAt: '2026-11-30T10:00:00.000Z',
      userId: 1,
      source: { sha256: 'b'.repeat(64), kind: 'HOURLY', checksumKnown: true },
      backupLog: current
    })

    expect(completePendingRestore(db, dbPath)).toBe('completed')

    expect(repo.listAll()).toEqual(current)
    const audit = db.prepare('SELECT user_id, action, details FROM AuditLog').all()
    expect(audit).toEqual([
      {
        user_id: 1,
        action: AUDIT_ACTIONS.BACKUP_RESTORE,
        details: JSON.stringify({ tür: 'HOURLY', sağlama: 'bbbbbbbbbbbb', kayıtlı: true })
      }
    ])
    expect(existsSync(markerPath(dbPath))).toBe(false)
    // Yeni kayıtlar eski kimliklerin üstünden devam eder.
    expect(repo.insert({ ...row(0), createdAt: 'x' }).id).toBe(4)
  })

  it('geri yüklenen veride kullanıcı yoksa denetim kaydı kullanıcısız yazılır', () => {
    writeRestoreMarker(dbPath, {
      version: 1,
      restoredAt: 'x',
      userId: 42,
      source: { sha256: 'c'.repeat(64), kind: null, checksumKnown: false },
      backupLog: []
    })
    completePendingRestore(db, dbPath)
    expect(db.prepare('SELECT user_id FROM AuditLog').pluck().get()).toBeNull()
  })

  it('bozuk işaret dosyası yok sayılır ve silinir; açılış engellenmez', () => {
    writeFileSync(markerPath(dbPath), '{bozuk')
    expect(completePendingRestore(db, dbPath)).toBe('invalid')
    expect(existsSync(markerPath(dbPath))).toBe(false)
    expect(db.prepare('SELECT COUNT(*) FROM AuditLog').pluck().get()).toBe(0)
  })
})
