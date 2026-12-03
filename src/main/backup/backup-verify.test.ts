import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createBackupSnapshot } from './backup-engine'
import { removeStaleVerifyFiles, RestoreRejectedError, verifyBackupFile } from './backup-verify'

const SCHEMA_VERSION = Math.max(...loadMigrations().map((m) => m.version))

let dir: string
let work: string
let db: Database.Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-verify-'))
  work = join(dir, 'Yedekler')
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Ahmet Yılmaz', 'CUSTOMER')").run()
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

async function goodBackup(): Promise<{ path: string; sha256: string }> {
  const snap = await createBackupSnapshot(db, { backupDir: work, appVersion: '0.1.0' })
  return { path: snap.filePath, sha256: snap.sha256 }
}

/** İçeriği verilen bayt dizisi olan .db.gz dosyası (sağlama toplamı beklenmez). */
function gz(name: string, content: Buffer): string {
  const path = join(dir, name)
  writeFileSync(path, gzipSync(content))
  return path
}

/** Ayrı bir SQLite dosyası oluşturup içeriğini gzip'ler. */
function sqliteGz(name: string, build: (d: Database.Database) => void): string {
  const raw = join(dir, `${name}.raw.db`)
  const d = new Database(raw)
  build(d)
  d.close()
  return gz(`${name}.db.gz`, readFileSync(raw))
}

async function rejection(promise: Promise<unknown>): Promise<string> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(RestoreRejectedError)
  expect((err as RestoreRejectedError).code).toBe('BACKUP_INVALID')
  return (err as RestoreRejectedError).reason
}

/** Çalışma klasöründe geçici `.restore-*` dosyası kalmamalı. */
function leftovers(): string[] {
  try {
    return readdirSync(work).filter((f) => f.startsWith('.restore-'))
  } catch {
    return []
  }
}

const opts = (path: string, expectedSha256: string | null = null) => ({
  path,
  expectedSha256,
  appSchemaVersion: SCHEMA_VERSION,
  workDir: work
})

describe('verifyBackupFile', () => {
  it('sağlam yedek geçer: açılmış veritabanı okunabilir, şema sürümü döner', async () => {
    const { path, sha256 } = await goodBackup()
    const verified = await verifyBackupFile(opts(path, sha256))
    try {
      expect(verified.sha256).toBe(sha256)
      expect(verified.schemaVersion).toBe(SCHEMA_VERSION)
      const copy = new Database(verified.dbPath, { readonly: true })
      expect(copy.prepare('SELECT name FROM AccountParty').pluck().all()).toEqual(['Ahmet Yılmaz'])
      copy.close()
    } finally {
      verified.discard()
    }
    expect(leftovers()).toEqual([])
  })

  it('sağlama toplamı beklenmezse (kayıtsız dosya) yine bütünlük kontrolüyle geçer', async () => {
    const { path } = await goodBackup()
    const verified = await verifyBackupFile(opts(path, null))
    verified.discard()
  })

  it('tek baytı değişmiş yedek sağlama toplamıyla reddedilir', async () => {
    const { path, sha256 } = await goodBackup()
    const bytes = readFileSync(path)
    bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 0x01
    writeFileSync(path, bytes)
    expect(await rejection(verifyBackupFile(opts(path, sha256)))).toBe('CHECKSUM_MISMATCH')
    expect(leftovers()).toEqual([])
  })

  it('kesilmiş (yarım) gzip reddedilir', async () => {
    const { path } = await goodBackup()
    const bytes = readFileSync(path)
    writeFileSync(path, bytes.subarray(0, bytes.length >> 1))
    expect(await rejection(verifyBackupFile(opts(path)))).toBe('NOT_GZIP')
    expect(leftovers()).toEqual([])
  })

  it('gzip olmayan dosya reddedilir', async () => {
    const path = join(dir, 'metin.db.gz')
    writeFileSync(path, 'bu bir yedek değil')
    expect(await rejection(verifyBackupFile(opts(path)))).toBe('NOT_GZIP')
  })

  it('içinde SQLite olmayan gzip reddedilir', async () => {
    const path = gz('metin.db.gz', Buffer.from('merhaba '.repeat(1000)))
    expect(await rejection(verifyBackupFile(opts(path)))).toBe('NOT_SQLITE')
    expect(leftovers()).toEqual([])
  })

  it('bozuk sayfalı veritabanı bütünlük kontrolünden geçmez', async () => {
    const raw = join(dir, 'bozuk.raw.db')
    const d = new Database(raw)
    d.pragma('page_size = 4096')
    d.exec('CREATE TABLE SchemaMigration (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
    d.exec("INSERT INTO SchemaMigration VALUES (1, 'x')")
    d.exec('CREATE TABLE T (id INTEGER PRIMARY KEY, v TEXT); CREATE INDEX t_v ON T (v)')
    const insert = d.prepare('INSERT INTO T (v) VALUES (?)')
    d.transaction(() => {
      for (let i = 0; i < 2000; i++) insert.run(`satır ${String(i)}`)
    })()
    d.close()
    const bytes = readFileSync(raw)
    // Başlık sayfasını değil, veri/indeks sayfalarını boz.
    for (let i = 4096 * 3; i < 4096 * 3 + 600; i++) bytes[i] = 0xaa
    const path = gz('bozuk.db.gz', bytes)
    const reason = await rejection(verifyBackupFile(opts(path)))
    expect(['INTEGRITY_FAILED', 'NOT_SQLITE']).toContain(reason)
    expect(leftovers()).toEqual([])
  })

  it('SchemaMigration tablosu olmayan veritabanı MHT yedeği sayılmaz', async () => {
    const path = sqliteGz('yabanci', (d) => d.exec('CREATE TABLE Musteri (id INTEGER)'))
    expect(await rejection(verifyBackupFile(opts(path)))).toBe('NOT_MHT')
  })

  it('uygulamadan daha yeni şemayla alınmış yedek reddedilir', async () => {
    const path = sqliteGz('yeni', (d) => {
      d.exec('CREATE TABLE SchemaMigration (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
      d.prepare("INSERT INTO SchemaMigration VALUES (?, 'x')").run(SCHEMA_VERSION + 1)
    })
    expect(await rejection(verifyBackupFile(opts(path)))).toBe('SCHEMA_TOO_NEW')
    expect(leftovers()).toEqual([])
  })

  it('daha eski şemalı yedek kabul edilir (açılışta migration tamamlar)', async () => {
    const path = sqliteGz('eski', (d) => {
      d.exec('CREATE TABLE SchemaMigration (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
      d.exec("INSERT INTO SchemaMigration VALUES (1, 'x')")
    })
    const verified = await verifyBackupFile(opts(path))
    expect(verified.schemaVersion).toBe(1)
    verified.discard()
  })

  it('dosya yoksa ne yapılacağını söyler', async () => {
    const err = await verifyBackupFile(opts(join(dir, 'yok.db.gz'))).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(RestoreRejectedError)
    expect((err as RestoreRejectedError).reason).toBe('SOURCE_MISSING')
    expect((err as RestoreRejectedError).message).toMatch(/USB bellek/)
  })
})

describe('removeStaleVerifyFiles', () => {
  it('yarım kalan doğrulamanın veritabanı kopyasını siler, başka dosyaya dokunmaz', async () => {
    // Doğrulama bitmeden zorla kapanma: açılmış kopya `discard` edilmeden kalır.
    const { path } = await goodBackup()
    const verified = await verifyBackupFile(opts(path))
    writeFileSync(`${verified.dbPath}-wal`, 'x')
    writeFileSync(join(work, '.restore-notlar.txt'), 'x')
    expect(removeStaleVerifyFiles(work)).toBe(2)
    expect(leftovers()).toEqual(['.restore-notlar.txt'])
    expect(readdirSync(work)).toHaveLength(2)
    expect(removeStaleVerifyFiles(join(dir, 'yok'))).toBe(0)
  })
})

describe('verifyBackupFile: yazılamayan çalışma klasörü (S9-A4.3)', () => {
  it('yedek "bozuk" sayılmaz; veri klasörü sorunu söylenir', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mht-verify-yaz-'))
    try {
      const source = join(dir, 'yedek.db.gz')
      writeFileSync(source, 'x')
      await expect(
        verifyBackupFile({
          path: source,
          expectedSha256: null,
          appSchemaVersion: 1,
          workDir: source
        })
      ).rejects.toMatchObject({
        code: 'BACKUP_FAILED',
        message: expect.stringContaining('veri klasörüne yazılamıyor') as string
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
