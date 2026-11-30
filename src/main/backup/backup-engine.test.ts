import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { openDatabase } from '../db/open-database'
import { AppError } from '../errors/app-error'
import {
  backupBaseName,
  createBackupSnapshot,
  removeStaleTempFiles,
  sha256File
} from './backup-engine'

let dir: string
let backupDir: string
let db: Database.Database

const FIXED = new Date(2026, 10, 30, 9, 5) // 30.11.2026 09:05 yerel saat

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-test-'))
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'source.db'), [
    {
      version: 1,
      name: 'ornek',
      sql: 'CREATE TABLE Item (id INTEGER PRIMARY KEY, name TEXT NOT NULL, amount_kurus INTEGER NOT NULL);'
    }
  ])
  const insert = db.prepare('INSERT INTO Item (name, amount_kurus) VALUES (?, ?)')
  for (let i = 1; i <= 50; i++) insert.run(`Kalem ${i}`, i * 1250)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Yedeği açıp içindeki SQLite dosyasını salt okunur açar. */
function openBackup(path: string): Database.Database {
  const restored = join(dir, `restored-${Date.now()}-${Math.random()}.db`)
  writeFileSync(restored, gunzipSync(readFileSync(path)))
  return new Database(restored, { readonly: true })
}

describe('backupBaseName', () => {
  it('yerel saate göre mht-YYYYMMDD-HHmm-sürüm biçimindedir', () => {
    expect(backupBaseName(FIXED, '0.1.0')).toBe('mht-20261130-0905-0.1.0')
  })

  it('dosya adına uygun olmayan sürüm yazılmaz', () => {
    expect(backupBaseName(FIXED, '../../x')).toBe('mht-20261130-0905-surumsuz')
  })
})

describe('removeStaleTempFiles', () => {
  it('yarım kalmış geçici dosyaları siler, tamamlanmış yedeğe ve başka dosyalara dokunmaz', async () => {
    const snap = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })
    writeFileSync(join(backupDir, '.snapshot-abc123.db'), 'x')
    writeFileSync(join(backupDir, 'mht-20261130-1000-0.1.0.db.gz.partial'), 'x')
    writeFileSync(join(backupDir, 'notlar.txt'), 'x')

    expect(removeStaleTempFiles(backupDir)).toBe(2)
    expect(readdirSync(backupDir).sort()).toEqual([snap.fileName, 'notlar.txt'].sort())
  })

  it('klasör yoksa hata vermez', () => {
    expect(removeStaleTempFiles(join(dir, 'yok'))).toBe(0)
  })
})

describe('createBackupSnapshot', () => {
  it('açılabilir, verisi kaynakla aynı ve sağlama toplamı tutan bir .db.gz üretir', async () => {
    const snap = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })

    expect(snap.fileName).toBe('mht-20261130-0905-0.1.0.db.gz')
    expect(snap.filePath).toBe(join(backupDir, snap.fileName))
    expect(snap.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(snap.sha256).toBe(createHash('sha256').update(readFileSync(snap.filePath)).digest('hex'))
    expect(snap.sha256).toBe(await sha256File(snap.filePath))
    expect(snap.sizeBytes).toBe(readFileSync(snap.filePath).length)

    const copy = openBackup(snap.filePath)
    try {
      expect(copy.pragma('integrity_check', { simple: true })).toBe('ok')
      const source = db.prepare('SELECT * FROM Item ORDER BY id').all()
      expect(copy.prepare('SELECT * FROM Item ORDER BY id').all()).toEqual(source)
      expect(copy.prepare('SELECT version FROM SchemaMigration').pluck().all()).toEqual([1])
    } finally {
      copy.close()
    }
  })

  it('geçici anlık görüntü ve yarım dosya bırakmaz', async () => {
    await createBackupSnapshot(db, { backupDir, appVersion: '0.1.0', now: () => FIXED })
    expect(readdirSync(backupDir)).toEqual(['mht-20261130-0905-0.1.0.db.gz'])
  })

  it('aynı dakikadaki ikinci yedek öncekinin üzerine yazmaz', async () => {
    const first = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })
    db.prepare('INSERT INTO Item (name, amount_kurus) VALUES (?, ?)').run('Yeni', 100)
    const second = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })
    const third = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })

    expect(second.fileName).toBe('mht-20261130-0905-0.1.0-2.db.gz')
    expect(third.fileName).toBe('mht-20261130-0905-0.1.0-3.db.gz')
    const firstCopy = openBackup(first.filePath)
    try {
      expect(firstCopy.prepare('SELECT COUNT(*) FROM Item').pluck().get()).toBe(50)
    } finally {
      firstCopy.close()
    }
  })

  it('WAL dosyasında bekleyen (checkpoint edilmemiş) kayıtları da içerir', async () => {
    db.pragma('wal_autocheckpoint = 0')
    db.prepare('INSERT INTO Item (name, amount_kurus) VALUES (?, ?)').run('WAL kaydı', 999)
    const snap = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => FIXED
    })
    const copy = openBackup(snap.filePath)
    try {
      expect(
        copy.prepare("SELECT amount_kurus FROM Item WHERE name = 'WAL kaydı'").pluck().get()
      ).toBe(999)
    } finally {
      copy.close()
    }
  })

  it('yedek klasörü oluşturulamazsa BACKUP_FAILED döner, dosya bırakmaz', async () => {
    const blocked = join(dir, 'dosya-olan-yol')
    writeFileSync(blocked, 'klasör değil')
    const error = await createBackupSnapshot(db, { backupDir: blocked, appVersion: '0.1.0' }).catch(
      (err: unknown) => err
    )
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(AppErrorCode.BACKUP_FAILED)
    expect(readFileSync(blocked, 'utf8')).toBe('klasör değil')
  })

  it('disk dolu hatasında ne yapılacağını söyleyen mesaj verir', async () => {
    const fullDb = {
      prepare: () => ({
        run: () => {
          throw Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' })
        }
      })
    } as unknown as Database.Database
    const error = await createBackupSnapshot(fullDb, { backupDir, appVersion: '0.1.0' }).catch(
      (err: unknown) => err
    )
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(AppErrorCode.BACKUP_FAILED)
    expect((error as AppError).message).toMatch(/diskte yer yok/)
    expect(readdirSync(backupDir)).toEqual([])
  })
})
