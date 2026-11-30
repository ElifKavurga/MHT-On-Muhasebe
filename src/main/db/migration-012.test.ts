import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
})
afterEach(() => {
  db.close()
})

const SHA = 'a'.repeat(64)

function insert(over: Record<string, unknown> = {}): void {
  const v = {
    kind: 'HOURLY',
    target: 'LOCAL',
    status: 'OK',
    file_name: 'mht-20261130-0905-0.1.0.db.gz',
    size_bytes: 1024,
    sha256: SHA,
    error_code: null,
    app_version: '0.1.0',
    ...over
  }
  db.prepare(
    `INSERT INTO BackupLog (kind, target, status, file_name, size_bytes, sha256, error_code, app_version)
     VALUES (@kind, @target, @status, @file_name, @size_bytes, @sha256, @error_code, @app_version)`
  ).run(v)
}

describe('migration 012: BackupLog', () => {
  it('tablo ve indeksler oluşur, created_at varsayılan değer alır', () => {
    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='BackupLog'")
      .pluck()
      .all()
    expect(indexes).toEqual(
      expect.arrayContaining(['idx_backup_log_created', 'idx_backup_log_target_status'])
    )
    insert()
    const createdAt = db.prepare('SELECT created_at FROM BackupLog').pluck().get() as string
    expect(createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })

  it('başarılı ve başarısız kayıt kabul edilir', () => {
    insert()
    insert({
      status: 'FAILED',
      file_name: null,
      size_bytes: null,
      sha256: null,
      error_code: 'DISK_FULL'
    })
    expect(db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()).toBe(2)
  })

  it.each([
    ['bilinmeyen tür', { kind: 'DAILY' }],
    ['bilinmeyen hedef', { target: 'S3' }],
    ['bilinmeyen durum', { status: 'PENDING' }],
    ['negatif boyut', { size_bytes: -1 }],
    ['kısa sağlama toplamı', { sha256: 'abc' }],
    ['OK ama dosya adı yok', { file_name: null }],
    ['OK ama sağlama toplamı yok', { sha256: null }],
    ['OK ama hata kodu var', { error_code: 'UNKNOWN' }],
    ['FAILED ama hata kodu yok', { status: 'FAILED', error_code: null }]
  ])('%s reddedilir', (_label, over) => {
    expect(() => {
      insert(over)
    }).toThrow(/CHECK constraint failed/)
  })
})
