import { expect, test } from '@playwright/test'
import Database from 'better-sqlite3'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from '@playwright/test'

/**
 * Sürüm geçişinde veri güvenliği: eski şemalı dolu veritabanı yükseltilmeden önce yedeklenir; yedek
 * alınamazsa ya da veritabanı daha yeni bir sürümdense uygulama açılmaz ve dosya değişmez.
 *
 * Açılış hatası penceresi yereldir; paketsiz sürümde mesaj `MHT_TEST_STARTUP_ERROR_FILE` dosyasına
 * yazılır.
 */

const electronPath = createRequire(join(process.cwd(), 'package.json'))('electron') as string
const migrationDir = join(process.cwd(), 'src', 'main', 'migrations')
const MIGRATIONS = readdirSync(migrationDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => ({
    version: Number(f.split('_')[0]),
    sql: readFileSync(join(migrationDir, f), 'utf8')
  }))
const LATEST = MIGRATIONS.at(-1)?.version ?? 0

let userDataDir: string

test.beforeEach(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-upgrade-'))
})

test.afterEach(() => {
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
})

const dbFile = (): string => join(userDataDir, 'mht_local.db')
const messageFile = (): string => join(userDataDir, 'acilis-hatasi.txt')

function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return { ...env, ...extra }
}

/** Son migration'ı uygulanmamış, içinde veri olan veritabanı. */
function createOldDatabase(): void {
  const db = new Database(dbFile())
  db.pragma('journal_mode = WAL')
  db.exec('CREATE TABLE SchemaMigration (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
  for (const m of MIGRATIONS.slice(0, -1)) {
    db.exec(m.sql)
    db.prepare('INSERT INTO SchemaMigration VALUES (?, ?)').run(m.version, new Date().toISOString())
  }
  db.close()
}

function newestVersion(): number {
  const db = new Database(dbFile(), { readonly: true })
  try {
    return db.prepare('SELECT MAX(version) FROM SchemaMigration').pluck().get() as number
  } finally {
    db.close()
  }
}

/** Açılışı hata mesajıyla bitmesi beklenen çalıştırma; mesajı döner. */
function runUntilExit(): string {
  const result = spawnSync(electronPath, ['.', `--user-data-dir=${userDataDir}`], {
    env: cleanEnv({ MHT_TEST_STARTUP_ERROR_FILE: messageFile() }),
    stdio: 'ignore',
    timeout: 30_000
  })
  expect(result.status).toBe(0)
  return readFileSync(messageFile(), 'utf8')
}

test('eski şemalı veritabanı yedeklenip yükseltilir', async () => {
  createOldDatabase()
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  const page = await app.firstWindow()
  await expect(page.getByRole('button', { name: 'Yeni kurulum' })).toBeVisible()
  await app.close()

  const backups = readdirSync(join(userDataDir, 'Yedekler'))
  expect(backups.filter((f) => /-guncelleme-oncesi\.db\.gz$/.test(f))).toHaveLength(1)
  expect(newestVersion()).toBe(LATEST)
})

test('yedek alınamazsa yükseltme yapılmaz', () => {
  createOldDatabase()
  writeFileSync(join(userDataDir, 'Yedekler'), 'klasör yerine dosya')
  const message = runUntilExit()
  expect(message).toContain('Güncelleme yapılmadı')
  expect(message).toContain('yeniden açın')
  expect(newestVersion()).toBe(LATEST - 1)
})

test('daha yeni sürümün veritabanı açılmaz ve değişmez', () => {
  createOldDatabase()
  const db = new Database(dbFile())
  db.prepare('INSERT INTO SchemaMigration VALUES (?, ?)').run(999, new Date().toISOString())
  db.close()
  const before = readFileSync(dbFile())

  expect(runUntilExit()).toContain('Uygulamayı güncelleyin')
  expect(readFileSync(dbFile()).equals(before)).toBe(true)
  expect(existsSync(join(userDataDir, 'Yedekler'))).toBe(false)
})
