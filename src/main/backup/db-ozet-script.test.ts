import type Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { BackupService } from '../services/backup-service'
import { DemoService } from '../services/demo-service'

/** S5-A6.3: kurtarma tatbikatı karşılaştırma betiği (`scripts/db-ozet.mjs`). */

const SCRIPT = resolve(__dirname, '../../../scripts/db-ozet.mjs')

let dir: string
let db: Database.Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-db-ozet-'))
  db = openDatabase(join(dir, 'kaynak.db'), loadMigrations())
  db.prepare("INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', 'x')").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  new DemoService(db, session, () => true).seedData()
})

afterEach(() => {
  if (db.open) db.close()
  rmSync(dir, { recursive: true, force: true })
})

interface Output {
  karşılaştırma: { konu: string; aynı: boolean }[]
}

function run(...args: string[]): { status: number; stdout: string } {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    }
  } catch (err) {
    const e = err as { status: number; stdout: string }
    return { status: e.status, stdout: e.stdout }
  }
}

async function backup(): Promise<string> {
  const record = await new BackupService(db, {
    backupDir: join(dir, 'Yedekler'),
    appVersion: '0.1.0'
  }).createLocalBackup('MANUAL')
  return join(dir, 'Yedekler', record.fileName ?? '')
}

describe('db-ozet betiği', () => {
  it('veritabanı ile yedeği (.db.gz) aynı bulur; çıkış kodu 0', async () => {
    const gz = await backup()
    db.close()
    const { status, stdout } = run(join(dir, 'kaynak.db'), gz, '--json')
    const out = JSON.parse(stdout) as Output
    expect(out.karşılaştırma.filter((r) => !r.aynı)).toEqual([])
    expect(status).toBe(0)
  })

  it('yedekten sonra eklenen hareketi farklı bulur; çıkış kodu 1', async () => {
    const gz = await backup()
    db.prepare(
      `INSERT INTO CashMovement (cash_account_id, type, amount, date)
       SELECT id, 'IN', 12345, '2026-11-30' FROM CashAccount LIMIT 1`
    ).run()
    db.close()
    const { status, stdout } = run(gz, join(dir, 'kaynak.db'), '--json')
    const diff = (JSON.parse(stdout) as Output).karşılaştırma.filter((r) => !r.aynı)
    expect(diff.map((r) => r.konu)).toEqual([
      'Kasa/banka bakiyeleri',
      'CashMovement (satır, parmak izi)'
    ])
    expect(status).toBe(1)
  })

  it('kişisel veri yazmaz: cari/ürün adı, kullanıcı adı, vergi no görünmez', () => {
    const names = db
      .prepare('SELECT name FROM AccountParty UNION SELECT name FROM Product')
      .pluck()
      .all() as string[]
    const taxNumbers = db
      .prepare('SELECT tax_number FROM AccountParty WHERE tax_number IS NOT NULL')
      .pluck()
      .all() as string[]
    db.close()
    const copy = join(dir, 'kopya.db')
    copyFileSync(join(dir, 'kaynak.db'), copy)
    const { stdout } = run(join(dir, 'kaynak.db'), copy)
    expect(stdout).toContain('Sonuç: tüm değerler aynı.')
    expect(names.length).toBeGreaterThan(0)
    for (const value of [...names, ...taxNumbers, 'elif']) expect(stdout).not.toContain(value)
  })
})
