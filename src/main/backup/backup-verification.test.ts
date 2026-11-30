import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { BackupService } from '../services/backup-service'
import { DemoService } from '../services/demo-service'
import { createBackupSnapshot, sha256File } from './backup-engine'

/**
 * S5-A1 kabul ölçütü: yedek dosyası açılır ve doğrulanır. Gerçek migration'larla kurulan,
 * örnek veriyle (cari, ürün, kasa, onaylı fatura, tahsilat) dolu veritabanının yedeği alınır;
 * yedek açılıp sağlama toplamı, SQLite bütünlüğü, şema ve tüm tabloların içeriği kaynakla karşılaştırılır.
 */

let dir: string
let backupDir: string
let dbPath: string
let db: Database.Database
const opened: Database.Database[] = []

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-verify-'))
  backupDir = join(dir, 'Yedekler')
  dbPath = join(dir, 'mht_local.db')
  db = openDatabase(dbPath, loadMigrations())
  const session = new SessionStore()
  session.start(1, 'test')
  new DemoService(db, session, () => true).seedData()
})

afterEach(() => {
  for (const handle of opened.splice(0)) handle.close()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

function service(): BackupService {
  return new BackupService(db, {
    backupDir,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, 5)
  })
}

/** Yedeği açar, içindeki SQLite dosyasını salt okunur açar. */
function openBackup(fileName: string): Database.Database {
  const restored = join(dir, `acilan-${opened.length}.db`)
  writeFileSync(restored, gunzipSync(readFileSync(join(backupDir, fileName))))
  const handle = new Database(restored, { readonly: true })
  opened.push(handle)
  return handle
}

function userTables(handle: Database.Database): string[] {
  return handle
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .pluck()
    .all() as string[]
}

function schema(handle: Database.Database): unknown[] {
  return handle
    .prepare(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name"
    )
    .all()
}

function rows(handle: Database.Database, table: string): unknown[] {
  return handle.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()
}

describe('yedek açılır ve doğrulanır', () => {
  it('örnek veriyle dolu veritabanının yedeği kaynakla birebir aynıdır', async () => {
    const record = await service().createLocalBackup('MANUAL')
    const fileName = record.fileName as string

    // Sağlama toplamı: BackupLog'daki değer dosyanın kendisiyle tutar.
    expect(record.sha256).toBe(await sha256File(join(backupDir, fileName)))

    const copy = openBackup(fileName)
    expect(copy.pragma('integrity_check', { simple: true })).toBe('ok')
    expect(copy.pragma('foreign_key_check')).toEqual([])
    expect(schema(copy)).toEqual(schema(db))

    const tables = userTables(db)
    expect(tables).toEqual(expect.arrayContaining(['AccountParty', 'Product', 'Invoice']))
    expect(userTables(copy)).toEqual(tables)
    for (const table of tables) {
      if (table === 'BackupLog') continue
      expect(rows(copy, table), table).toEqual(rows(db, table))
    }
    // Yedeğin kendi kaydı anlık görüntüden sonra yazılır; yedekte yer almaz.
    expect(rows(copy, 'BackupLog')).toEqual([])
    expect(rows(db, 'BackupLog')).toHaveLength(1)
  })

  it('örnek veri gerçekten yedekte: cari, ürün, onaylı fatura ve hareketler sayıları dolu', async () => {
    const record = await service().createLocalBackup('MANUAL')
    const copy = openBackup(record.fileName as string)
    const count = (table: string, where = ''): number =>
      copy.prepare(`SELECT COUNT(*) FROM ${table} ${where}`).pluck().get() as number

    expect(count('AccountParty')).toBeGreaterThan(0)
    expect(count('Product')).toBeGreaterThan(0)
    expect(count('Invoice', "WHERE status = 'ISSUED'")).toBeGreaterThan(0)
    expect(count('StockMovement')).toBeGreaterThan(0)
    expect(count('AccountMovement')).toBeGreaterThan(0)
    expect(count('CashMovement')).toBeGreaterThan(0)
  })

  it('içeriği değişmiş yedek dosyası sağlama toplamıyla fark edilir', async () => {
    const record = await service().createLocalBackup('MANUAL')
    const path = join(backupDir, record.fileName as string)
    const bytes = readFileSync(path)
    bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 0xff
    writeFileSync(path, bytes)

    expect(await sha256File(path)).not.toBe(record.sha256)
  })
})

describe('anlık görüntü tutarlılığı', () => {
  it('başka bağlantıdaki commit edilmemiş yazma yedeğe girmez, commit edilmiş WAL kaydı girer', async () => {
    const other = new Database(dbPath)
    opened.push(other)
    other.pragma('wal_autocheckpoint = 0')
    other
      .prepare("INSERT INTO Setting (key, value, updated_at) VALUES ('test.commit', '1', 'x')")
      .run()
    other.exec('BEGIN IMMEDIATE')
    other
      .prepare("INSERT INTO Setting (key, value, updated_at) VALUES ('test.uncommitted', '1', 'x')")
      .run()

    // Motor doğrudan çağrılır: servis yedekten sonra BackupLog'a yazar ve diğer bağlantının yazma
    // kilidini bekler. Uygulama tek bağlantı kullandığı için bu durum gerçekte oluşmaz.
    const snap = await createBackupSnapshot(db, {
      backupDir,
      appVersion: '0.1.0',
      now: () => new Date(2026, 10, 30, 9, 5)
    })
    other.exec('ROLLBACK')

    const copy = openBackup(snap.fileName)
    const keys = copy.prepare("SELECT key FROM Setting WHERE key LIKE 'test.%'").pluck().all()
    expect(keys).toEqual(['test.commit'])
  })

  it('aynı bağlantıda açık transaction varken yedek alınmaz, dosya bırakmaz', async () => {
    db.exec('BEGIN')
    try {
      await expect(service().createLocalBackup('HOURLY')).rejects.toMatchObject({
        code: AppErrorCode.BACKUP_FAILED
      })
    } finally {
      db.exec('ROLLBACK')
    }
    expect(readdirSync(backupDir)).toEqual([])
  })
})
