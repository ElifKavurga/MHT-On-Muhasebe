import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
})
afterEach(() => {
  db.close()
})

describe('migration 013: BackupLog.pruned_at', () => {
  it('sütun eklenir, varsayılanı null, işaretlenebilir', () => {
    const columns = db.prepare('PRAGMA table_info(BackupLog)').all() as { name: string }[]
    expect(columns.map((c) => c.name)).toContain('pruned_at')

    db.prepare(
      `INSERT INTO BackupLog (kind, target, status, file_name, size_bytes, sha256, app_version)
       VALUES ('HOURLY', 'LOCAL', 'OK', 'mht-20261130-0905-0.1.0.db.gz', 10, ?, '0.1.0')`
    ).run('b'.repeat(64))
    expect(db.prepare('SELECT pruned_at FROM BackupLog').pluck().get()).toBeNull()
    db.prepare("UPDATE BackupLog SET pruned_at = '2026-11-30T00:00:00.000Z'").run()
    expect(db.prepare('SELECT pruned_at FROM BackupLog').pluck().get()).toBe(
      '2026-11-30T00:00:00.000Z'
    )
  })
})
