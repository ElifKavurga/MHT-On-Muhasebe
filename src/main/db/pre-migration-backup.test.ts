import Database from 'better-sqlite3'
import type * as NodeFs from 'node:fs'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sha256File } from '../backup/backup-engine'
import { verifyBackupFile } from '../backup/backup-verify'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { type Migration, sortMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'
import { openDatabase } from './open-database'
import { PreMigrationBackupError } from './pre-migration-backup'
import { DatabaseTooNewError } from './schema-version'

/** Dosya yazarken verilecek hata kodu (disk dolu benzetimi); null ise gerçek yazma. */
const fault = vi.hoisted(() => ({ writeCode: null as string | null }))

vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof NodeFs>()
  return {
    ...real,
    writeFileSync: (...args: Parameters<typeof real.writeFileSync>) => {
      if (fault.writeCode && String(args[0]).endsWith('.partial')) {
        throw Object.assign(new Error('yazılamadı'), { code: fault.writeCode })
      }
      real.writeFileSync(...args)
    }
  }
})

const ALL = sortMigrations(loadMigrations())
const LATEST = ALL.at(-1) as Migration
const OLD = ALL.slice(0, -1)

let dir: string
let dbPath: string
let backupDir: string

beforeEach(() => {
  fault.writeCode = null
  dir = mkdtempSync(join(tmpdir(), 'mht-premig-'))
  dbPath = join(dir, 'mht_local.db')
  backupDir = join(dir, 'Yedekler')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const options = () => ({
  backupDir,
  appVersion: '1.0.0',
  now: () => new Date(2026, 11, 4, 12, 30)
})

/** Eski sürümün bıraktığı, içinde veri olan veritabanı. */
function createOldDatabase(): void {
  const db = openDatabase(dbPath, OLD)
  db.prepare("INSERT INTO Setting (key, value) VALUES ('test.kayit', 'eski veri')").run()
  db.close()
}

function versions(path: string): number[] {
  const db = new Database(path, { readonly: true })
  try {
    return db
      .prepare('SELECT version FROM SchemaMigration ORDER BY version')
      .pluck()
      .all() as number[]
  } finally {
    db.close()
  }
}

const backupFiles = (): string[] => (existsSync(backupDir) ? readdirSync(backupDir) : [])

describe('migration öncesi yedek', () => {
  it('dolu veritabanında eski şemayla yedek alır, sağlama toplamını kaydeder, sonra yükseltir', async () => {
    createOldDatabase()
    const db = openDatabase(dbPath, ALL, options())
    const [record] = new BackupLogRepository(db).list(1, 10).items
    db.close()

    expect(backupFiles()).toEqual(['mht-20261204-1230-1.0.0-guncelleme-oncesi.db.gz'])
    expect(record).toMatchObject({ kind: 'MANUAL', target: 'LOCAL', status: 'OK' })
    expect(record?.fileName).toBe(backupFiles()[0])
    const path = join(backupDir, record?.fileName ?? '')
    expect(record?.sha256).toBe(await sha256File(path))
    expect(versions(dbPath)).toContain(LATEST.version)

    const verified = await verifyBackupFile({
      path,
      expectedSha256: record?.sha256 ?? '',
      appSchemaVersion: LATEST.version,
      workDir: dir
    })
    expect(verified.schemaVersion).toBe(OLD.at(-1)?.version)
    const copy = new Database(verified.dbPath, { readonly: true })
    expect(copy.prepare("SELECT value FROM Setting WHERE key = 'test.kayit'").pluck().get()).toBe(
      'eski veri'
    )
    copy.close()
    verified.discard()
  })

  it('yeni (boş) veritabanında ve bekleyen migration yokken yedek almaz', () => {
    openDatabase(dbPath, ALL, options()).close()
    openDatabase(dbPath, ALL, options()).close()
    expect(backupFiles()).toEqual([])
  })

  it('BackupLog’dan eski şemada da dosyayı alır', () => {
    openDatabase(dbPath, ALL.slice(0, 3)).close()
    openDatabase(dbPath, ALL, options()).close()
    expect(backupFiles()).toHaveLength(1)
  })

  it.each([
    ['ENOSPC', /diskte yer yok|Diskte yer yok/],
    ['EACCES', /Yedekler klasörüne yazılamıyor/]
  ])('yedek yazılamazsa (%s) migration çalışmaz, mesaj nedeni söyler', (code, reason) => {
    createOldDatabase()
    fault.writeCode = code
    let caught: unknown
    try {
      openDatabase(dbPath, ALL, options())
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(PreMigrationBackupError)
    expect((caught as PreMigrationBackupError).userMessage).toMatch(reason)
    expect((caught as PreMigrationBackupError).userMessage).toMatch(/yeniden açın/)
    expect(versions(dbPath)).not.toContain(LATEST.version)
    expect(backupFiles()).toEqual([])
  })

  it('yedek klasörü oluşturulamazsa migration çalışmaz', () => {
    createOldDatabase()
    writeFileSync(backupDir, 'klasör değil')
    expect(() => openDatabase(dbPath, ALL, options())).toThrow(PreMigrationBackupError)
    expect(versions(dbPath)).not.toContain(LATEST.version)
  })
})

describe('daha yeni şemalı veritabanı', () => {
  const future: Migration = { version: 999, name: 'gelecek', sql: 'CREATE TABLE Gelecek (id);' }

  it('açılmaz; dosya değişmez ve yedek alınmaz', () => {
    openDatabase(dbPath, [...ALL, future]).close()
    const before = readFileSync(dbPath)
    expect(() => openDatabase(dbPath, ALL, options())).toThrow(DatabaseTooNewError)
    expect(readFileSync(dbPath).equals(before)).toBe(true)
    expect(backupFiles()).toEqual([])
  })

  it('yeni sürüm yalnızca WAL’da duruyorsa da reddeder, WAL’ı dosyaya aktarmaz', () => {
    // Zorla kapanmış yeni sürüm: açık bağlantının dosyaları kopyalanır.
    const sourceDir = mkdtempSync(join(tmpdir(), 'mht-premig-kaynak-'))
    const source = join(sourceDir, 'kaynak.db')
    openDatabase(source, ALL).close()
    const writer = openDatabase(source, [...ALL, future])
    copyFileSync(source, dbPath)
    copyFileSync(`${source}-wal`, `${dbPath}-wal`)
    writer.close()
    rmSync(sourceDir, { recursive: true, force: true })

    const main = readFileSync(dbPath)
    const wal = readFileSync(`${dbPath}-wal`)
    expect(() => openDatabase(dbPath, ALL, options())).toThrow(DatabaseTooNewError)
    expect(readFileSync(dbPath).equals(main)).toBe(true)
    expect(readFileSync(`${dbPath}-wal`).equals(wal)).toBe(true)
  })
})
