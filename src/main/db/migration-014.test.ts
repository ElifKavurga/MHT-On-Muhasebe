import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare(
    `INSERT INTO BackupLog (id, kind, target, status, file_name, size_bytes, sha256, app_version)
     VALUES (1, 'HOURLY', 'LOCAL', 'OK', 'mht-20261130-0905-0.1.0.db.gz', 10, ?, '0.1.0')`
  ).run('b'.repeat(64))
})
afterEach(() => {
  db.close()
})

const insert = (sql: string) => () => db.prepare(sql).run()

describe('migration 014: DriveUploadQueue', () => {
  it('varsayılan durum PENDING, deneme 0', () => {
    db.prepare(
      "INSERT INTO DriveUploadQueue (backup_log_id, next_attempt_at) VALUES (1, '2026-11-30T00:00:00.000Z')"
    ).run()
    expect(db.prepare('SELECT status, attempts FROM DriveUploadQueue').get()).toEqual({
      status: 'PENDING',
      attempts: 0
    })
  })

  it('aynı yedek iki kez kuyruğa giremez; olmayan yedeğe bağlanamaz', () => {
    const q = "INSERT INTO DriveUploadQueue (backup_log_id, next_attempt_at) VALUES (1, 'x')"
    db.prepare(q).run()
    expect(insert(q)).toThrow(/UNIQUE/)
    expect(
      insert("INSERT INTO DriveUploadQueue (backup_log_id, next_attempt_at) VALUES (99, 'x')")
    ).toThrow(/FOREIGN KEY/)
  })

  it('geçersiz durum ve Drive kimliksiz UPLOADED reddedilir', () => {
    expect(
      insert(
        "INSERT INTO DriveUploadQueue (backup_log_id, status, next_attempt_at) VALUES (1, 'SENT', 'x')"
      )
    ).toThrow(/CHECK/)
    expect(
      insert(
        "INSERT INTO DriveUploadQueue (backup_log_id, status, next_attempt_at) VALUES (1, 'UPLOADED', 'x')"
      )
    ).toThrow(/CHECK/)
  })
})
