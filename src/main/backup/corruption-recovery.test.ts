import Database from 'better-sqlite3'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { countForeignKeyViolations, DatabaseCorruptError } from '../db/integrity'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createBackupSnapshot } from './backup-engine'
import {
  CHOICE_FILE,
  CHOICE_LATEST,
  CHOICE_QUIT,
  listLocalBackups,
  type RecoveryOptions,
  replaceCorruptDatabase,
  runCorruptionRecovery
} from './corruption-recovery'
import { completePendingRestore } from './restore-complete'
import { readRestoreMarker } from './restore-swap'

/** S9-A3.4 (NFR-06): açılış bütünlük kontrolü ve bozuk veritabanından yedekle dönüş. */

const MIGRATIONS = loadMigrations()
const SCHEMA_VERSION = Math.max(...MIGRATIONS.map((m) => m.version))

let dir: string
let dbPath: string
let backupDir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-bozuk-'))
  dbPath = join(dir, 'mht_local.db')
  backupDir = join(dir, 'Yedekler')
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const insertParty = (db: Database.Database, name: string): void => {
  db.prepare("INSERT INTO AccountParty (name, type) VALUES (?, 'CUSTOMER')").run(name)
}

const partyNames = (): string[] => {
  const db = openDatabase(dbPath, MIGRATIONS)
  try {
    return db.prepare('SELECT name FROM AccountParty ORDER BY id').pluck().all() as string[]
  } finally {
    db.close()
  }
}

/** Sağlam veritabanı, "Yedekteki" carisiyle bir yedek, sonra bir cari daha; dönüş: yedek yolu. */
async function setup(at = new Date(2026, 11, 3, 14, 5)): Promise<string> {
  const db = openDatabase(dbPath, MIGRATIONS)
  insertParty(db, 'Yedekteki')
  const snap = await createBackupSnapshot(db, { backupDir, appVersion: '0.1.0', now: () => at })
  insertParty(db, 'Sonradan')
  db.close()
  return snap.filePath
}

/** Ortadaki sayfaları çöple doldurur: başlık sağlam, içerik bozuk. */
function damagePages(): void {
  const pages = statSync(dbPath).size / 4096
  const fd = openSync(dbPath, 'r+')
  const junk = Buffer.alloc(4096, 0xab)
  for (let page = 2; page < pages; page += 2) writeSync(fd, junk, 0, junk.length, page * 4096)
  closeSync(fd)
}

const destroyHeader = (): void => {
  writeFileSync(dbPath, 'bu bir veritabanı değil '.repeat(500))
}

function options(choices: string[], extra: Partial<Pick<RecoveryOptions, 'pickFile'>> = {}) {
  const ask = vi.fn<RecoveryOptions['ask']>(() => Promise.resolve(choices.shift() ?? CHOICE_QUIT))
  const showError = vi.fn<RecoveryOptions['showError']>(() => Promise.resolve())
  return {
    dbPath,
    backupDir,
    appSchemaVersion: SCHEMA_VERSION,
    ask,
    showError,
    pickFile: () => Promise.resolve(null),
    now: () => new Date('2026-12-03T12:00:00.000Z'),
    ...extra
  }
}

const strays = (): string[] => readdirSync(dir).filter((f) => f.startsWith('.restore-'))

describe('açılış bütünlük kontrolü', () => {
  it('sağlam veritabanı açılır', async () => {
    await setup()
    expect(partyNames()).toEqual(['Yedekteki', 'Sonradan'])
  })

  it('veritabanı olmayan dosyada DatabaseCorruptError verir', async () => {
    await setup()
    destroyHeader()
    expect(() => openDatabase(dbPath, MIGRATIONS)).toThrow(DatabaseCorruptError)
  })

  it('başlığı sağlam ama sayfaları bozuk dosyayı da yakalar', async () => {
    await setup()
    damagePages()
    expect(() => openDatabase(dbPath, MIGRATIONS)).toThrow(DatabaseCorruptError)
  })

  it('okunabilen ama kısıtları çiğneyen kayıt da yakalanır', async () => {
    await setup()
    const raw = new Database(dbPath)
    raw.exec('CREATE TABLE k (n INTEGER CHECK (n > 0))')
    raw.pragma('ignore_check_constraints = ON')
    raw.exec('INSERT INTO k VALUES (-1)')
    raw.close()
    expect(() => openDatabase(dbPath, MIGRATIONS)).toThrow(DatabaseCorruptError)
  })

  it('migration hatası bozulma sayılmaz', () => {
    const broken = [{ version: 1, name: 'hatali', sql: 'BU SQL DEĞİL' }]
    expect(() => openDatabase(dbPath, broken)).toThrow(/uygulanamadı/)
    expect(() => openDatabase(dbPath, broken)).not.toThrow(DatabaseCorruptError)
  })

  it('karşılığı olmayan bağlantı uygulamayı durdurmaz, sayılır', async () => {
    await setup()
    const raw = new Database(dbPath)
    raw.pragma('foreign_keys = OFF')
    raw.exec('CREATE TABLE a (id INTEGER PRIMARY KEY); CREATE TABLE b (a INTEGER REFERENCES a(id))')
    raw.exec('INSERT INTO b VALUES (99)')
    raw.close()
    const db = openDatabase(dbPath, MIGRATIONS)
    expect(countForeignKeyViolations(db)).toBe(1)
    db.close()
  })
})

describe('yerel yedek listesi', () => {
  it('en yeni önce; yedek olmayan dosyalar alınmaz', async () => {
    const first = await setup(new Date(2026, 11, 1, 9, 0))
    const second = join(backupDir, 'mht-20261202-1000-0.1.0.db.gz')
    writeFileSync(second, 'x')
    writeFileSync(join(backupDir, 'notlar.txt'), 'x')
    utimesSync(second, new Date(2020, 0, 1), new Date(2020, 0, 1))
    expect(listLocalBackups(backupDir)).toEqual([
      { path: second, takenAt: '02.12.2026 10:00' },
      { path: first, takenAt: '01.12.2026 09:00' }
    ])
    expect(listLocalBackups(join(dir, 'yok'))).toEqual([])
  })
})

describe('bozuk veritabanından dönüş', () => {
  it('bozuk yeni yedeği atlar, son sağlam yedeği geri yükler, bozuk dosyayı saklar', async () => {
    await setup()
    writeFileSync(join(backupDir, 'mht-20261203-1500-0.1.0.db.gz'), 'bozuk yedek')
    destroyHeader()
    const damaged = readFileSync(dbPath)
    const opts = options([CHOICE_LATEST])

    expect(await runCorruptionRecovery(opts)).toBe('restored')

    const [, detail, buttons] = opts.ask.mock.calls[0] ?? []
    expect(detail).toContain('03.12.2026 14:05')
    expect(buttons).toEqual([CHOICE_LATEST, CHOICE_FILE, CHOICE_QUIT])
    expect(readFileSync(join(dir, 'mht_local-bozuk-20261203120000.db'))).toEqual(damaged)
    expect(partyNames()).toEqual(['Yedekteki'])
    expect(strays()).toEqual([])
  })

  it('yeniden açılışta denetim kaydı yazılır, yedeğin içindeki kayıtlar silinmez', async () => {
    await setup()
    destroyHeader()
    await runCorruptionRecovery(options([CHOICE_LATEST]))
    const db = openDatabase(dbPath, MIGRATIONS)
    db.prepare(
      `INSERT INTO BackupLog (kind, target, status, file_name, size_bytes, sha256, app_version)
       VALUES ('MANUAL', 'LOCAL', 'OK', 'a.db.gz', 1, ?, '0.1.0')`
    ).run('a'.repeat(64))
    expect(completePendingRestore(db, dbPath)).toBe('completed')
    expect(db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()).toBe(1)
    expect(
      db
        .prepare('SELECT COUNT(*) FROM AuditLog WHERE action = ?')
        .pluck()
        .get(AUDIT_ACTIONS.BACKUP_RESTORE)
    ).toBe(1)
    db.close()
    expect(readRestoreMarker(dbPath)).toBeNull()
  })

  it('Kapat hiçbir şeyi değiştirmez', async () => {
    await setup()
    destroyHeader()
    const damaged = readFileSync(dbPath)
    expect(await runCorruptionRecovery(options([CHOICE_QUIT]))).toBe('quit')
    expect(readFileSync(dbPath)).toEqual(damaged)
    expect(strays()).toEqual([])
    expect(readRestoreMarker(dbPath)).toBeNull()
  })

  it('yedek yoksa dosya seçtirir; bozuk seçimde hata gösterip yeniden sorar', async () => {
    const good = await setup()
    const usb = join(dir, 'usb.db.gz')
    writeFileSync(usb, readFileSync(good))
    const bad = join(dir, 'bozuk.db.gz')
    writeFileSync(bad, 'x')
    rmSync(backupDir, { recursive: true })
    destroyHeader()
    const picks = [null, bad, usb]
    const opts = options([CHOICE_FILE, CHOICE_FILE, CHOICE_FILE], {
      pickFile: () => Promise.resolve(picks.shift() ?? null)
    })

    expect(await runCorruptionRecovery(opts)).toBe('restored')
    expect(opts.ask.mock.calls[0]?.[2]).toEqual([CHOICE_FILE, CHOICE_QUIT])
    expect(opts.showError).toHaveBeenCalledTimes(1)
    expect(opts.showError.mock.calls[0]?.[0]).toContain('Yedek reddedildi')
    expect(partyNames()).toEqual(['Yedekteki'])
    expect(existsSync(usb)).toBe(true)
    expect(strays()).toEqual([])
  })

  it('yerine koyma başarısız olursa bozuk dosya eski adına döner', async () => {
    await setup()
    destroyHeader()
    const damaged = readFileSync(dbPath)
    expect(() => replaceCorruptDatabase(dbPath, join(dir, 'yok.db'), new Date())).toThrow()
    expect(readFileSync(dbPath)).toEqual(damaged)
    expect(readdirSync(dir).filter((f) => f.includes('-bozuk-'))).toEqual([])
  })
})

describe('bozuk veritabanından dönüş: yazma sorunu (S9-A4.3)', () => {
  it('yedekler denetlenemiyorsa "sağlam yedek yok" demez, nedeni söyler', async () => {
    await setup()
    const notAFolder = join(dir, 'klasor-degil')
    writeFileSync(notAFolder, 'x')
    const opts = { ...options([CHOICE_QUIT]), dbPath: join(notAFolder, 'mht_local.db') }

    expect(await runCorruptionRecovery(opts)).toBe('quit')

    const detail = opts.ask.mock.calls[0]?.[1]
    expect(detail).toContain('veri klasörüne yazılamıyor')
    expect(detail).not.toContain('sağlam bir yedek bulunamadı')
  })

  it('geri yükleme yazılamazsa bozuk dosya yerinde kalır, sonra yeniden sorulur', async () => {
    await setup()
    destroyHeader()
    const damaged = readFileSync(dbPath)
    // İşaret dosyasının geçici adında klasör: yazma başarısız olur.
    mkdirSync(join(dir, 'restore-pending.json.tmp'))
    const opts = options([CHOICE_LATEST, CHOICE_QUIT])

    expect(await runCorruptionRecovery(opts)).toBe('quit')

    expect(opts.showError.mock.calls[0]?.[0]).toContain('bozuk dosya yerinde duruyor')
    expect(opts.ask).toHaveBeenCalledTimes(2)
    expect(readFileSync(dbPath)).toEqual(damaged)
    expect(strays()).toEqual([])
  })
})
