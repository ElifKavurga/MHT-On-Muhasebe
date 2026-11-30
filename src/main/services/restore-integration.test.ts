import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { BackupScheduler, CLEAN_SHUTDOWN_KEY } from '../backup/backup-scheduler'
import { completePendingRestore } from '../backup/restore-complete'
import { readRestoreMarker } from '../backup/restore-swap'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { SettingRepository } from '../repositories/setting-repository'
import { AccountMovementService } from './account-movement-service'
import { BackupService } from './backup-service'
import { CashAccountService } from './cash-account-service'
import { DemoService } from './demo-service'
import { InvoicePaymentService } from './invoice-payment-service'
import { InvoiceService } from './invoice-service'
import { ProductService } from './product-service'
import { type DatabaseHandle, RestoreService } from './restore-service'

/**
 * S5-A3.4 kabul ölçütü: bozuk yedek reddedilir; sağlam yedek geri yüklenince veriler birebir aynıdır.
 * Örnek veri (cari, ürün, kasa, onaylı/taslak fatura, tahsilat, virman) → yedek → yeni fatura ve
 * tahsilat → geri yükleme → "yeniden açılış" → cari bakiyeleri, stoklar, kasa bakiyeleri, fatura
 * numaraları ve kullanıcı yedektekiyle aynı.
 */

const SCHEMA_VERSION = Math.max(...loadMigrations().map((m) => m.version))

let dir: string
let dbPath: string
let backupDir: string
let db: Database.Database
let closed: boolean
let session: SessionStore
let backups: BackupService
let scheduler: BackupScheduler
let relaunch: ReturnType<typeof vi.fn<() => void>>
let handle: DatabaseHandle
let minute = 0

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-restore-integration-'))
  dbPath = join(dir, 'mht_local.db')
  backupDir = join(dir, 'Yedekler')
  db = openDatabase(dbPath, loadMigrations())
  closed = false
  db.prepare(
    "INSERT INTO User (id, username, password_hash) VALUES (1, 'elif', '$2b$10$sahte-ozet-test')"
  ).run()
  new SettingRepository(db).set(CLEAN_SHUTDOWN_KEY, '1')
  session = new SessionStore()
  session.start(1, 'elif')
  new DemoService(db, session, () => true).seedData()
  backups = new BackupService(db, {
    backupDir,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  scheduler = new BackupScheduler(db, backups)
  scheduler.start()
  relaunch = vi.fn<() => void>()
  handle = {
    dbPath,
    close: () => {
      db.close()
      closed = true
    },
    relaunch
  }
})

afterEach(() => {
  scheduler.stop()
  if (!closed) db.close()
  rmSync(dir, { recursive: true, force: true })
})

function restoreService(chooseFile: () => Promise<string | null> = () => Promise.resolve(null)) {
  return new RestoreService(db, session, backups, chooseFile, {
    appSchemaVersion: SCHEMA_VERSION,
    scheduler,
    database: handle
  })
}

/** Servislerin gösterdiği iş durumu: bakiyeler hareketlerden türetilir (kural 4). */
function businessState(d: Database.Database) {
  const s = new SessionStore()
  s.start(1, 'elif')
  const parties = d.prepare('SELECT id, name FROM AccountParty ORDER BY id').all() as {
    id: number
    name: string
  }[]
  const movements = new AccountMovementService(d, s)
  return {
    partyBalances: parties.map((p) => ({
      name: p.name,
      ...movements.getAccountPartyDetailWithSummary({ accountPartyId: p.id }).summary
    })),
    stock: new ProductService(d, s)
      .list({ isActive: 'all', page: 1, pageSize: 100 })
      .items.map((p) => ({ code: p.code, stock: p.stockQuantity })),
    cash: new CashAccountService(d, s)
      .list({ isActive: 'all', page: 1, pageSize: 100 })
      .items.map((a) => ({ name: a.name, balance: a.balance })),
    invoices: d.prepare('SELECT invoice_number, type, status FROM Invoice ORDER BY id').all(),
    payments: d.prepare('SELECT COUNT(*) FROM Payment').pluck().get(),
    users: d.prepare('SELECT id, username, password_hash FROM User ORDER BY id').all()
  }
}

/** Yedekten sonra veriyi değiştirir: yeni onaylı satış faturası ve tahsilatı. */
function changeData(): void {
  const customer = db
    .prepare("SELECT id FROM AccountParty WHERE type = 'CUSTOMER' ORDER BY id LIMIT 1")
    .pluck()
    .get() as number
  const product = db.prepare('SELECT id FROM Product ORDER BY id LIMIT 1').pluck().get() as number
  const cash = db.prepare('SELECT id FROM CashAccount ORDER BY id LIMIT 1').pluck().get() as number
  const invoice = new InvoiceService(db, session).create({
    type: 'SALES',
    accountPartyId: customer,
    issueDate: '2026-11-30',
    items: [{ productId: product, quantity: 1, unitPrice: 3_200_000, vatRate: 20 }]
  })
  new InvoicePaymentService(db, session).payInvoice({
    invoiceId: invoice.id,
    cashAccountId: cash,
    amount: 1_000_000,
    date: '2026-11-30'
  })
}

async function takeBackup() {
  const run = await scheduler.run('HOURLY', { force: true })
  if (run.status !== 'created') throw new Error('yedek alınmadı')
  return run.record
}

function reopenAfterRelaunch(): Database.Database {
  const reopened = openDatabase(dbPath, loadMigrations())
  completePendingRestore(reopened, dbPath)
  return reopened
}

describe('sağlam yedek geri yüklenince veriler birebir aynıdır', () => {
  it('fatura ve tahsilat sonrası geri yükleme: bakiyeler, stok, kasa, numaralar ve kullanıcı yedektekiyle aynı', async () => {
    const atBackup = businessState(db)
    const record = await takeBackup()

    changeData()
    const changed = businessState(db)
    expect(changed).not.toEqual(atBackup)
    expect(changed.invoices.length).toBe(atBackup.invoices.length + 1)

    expect(await restoreService().restore({ source: 'backup', backupId: record.id })).toEqual({
      status: 'restarting'
    })
    expect(relaunch).toHaveBeenCalledTimes(1)

    const reopened = reopenAfterRelaunch()
    try {
      expect(businessState(reopened)).toEqual(atBackup)
      expect(reopened.pragma('integrity_check', { simple: true })).toBe('ok')
      expect(reopened.pragma('foreign_key_check')).toEqual([])
    } finally {
      reopened.close()
    }
  })

  it('USB/klasördeki kayıtsız kopyadan geri yükleme de aynı sonucu verir', async () => {
    const atBackup = businessState(db)
    const record = await takeBackup()
    const usbCopy = join(dir, 'usb-yedek.db.gz')
    writeFileSync(usbCopy, readFileSync(join(backupDir, record.fileName as string)))
    changeData()

    const s = restoreService(() => Promise.resolve(usbCopy))
    const picked = await s.pickFile()
    if (picked.status !== 'picked') throw new Error('seçilmedi')
    await s.restore({ source: 'file', token: picked.token })

    const reopened = reopenAfterRelaunch()
    try {
      expect(businessState(reopened)).toEqual(atBackup)
    } finally {
      reopened.close()
    }
  })
})

describe('bozuk yedek reddedilir, mevcut veri hiç değişmez', () => {
  type Corrupt = (path: string) => void
  const corruptions: [string, Corrupt][] = [
    [
      'tek baytı değişmiş',
      (p) => {
        const b = readFileSync(p)
        b[b.length >> 1] = (b[b.length >> 1] ?? 0) ^ 0x01
        writeFileSync(p, b)
      }
    ],
    [
      'yarıda kesilmiş',
      (p) => {
        writeFileSync(p, readFileSync(p).subarray(0, 200))
      }
    ],
    [
      'gzip değil',
      (p) => {
        writeFileSync(p, 'bozuk')
      }
    ],
    [
      'içinde SQLite yok',
      (p) => {
        writeFileSync(p, gzipSync(Buffer.from('x'.repeat(5000))))
      }
    ],
    [
      'silinmiş',
      (p) => {
        rmSync(p)
      }
    ]
  ]

  it.each(corruptions)('%s: listeden geri yükleme reddedilir', async (_label, corrupt) => {
    changeData()
    const record = await takeBackup()
    const before = businessState(db)
    const backupCount = db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()
    corrupt(join(backupDir, record.fileName as string))

    const err = await restoreService()
      .restore({ source: 'backup', backupId: record.id })
      .catch((e: unknown) => e)

    expect(err).toMatchObject({
      code: expect.stringMatching(/^(BACKUP_INVALID|NOT_FOUND)$/) as unknown
    })
    expect(closed).toBe(false)
    expect(relaunch).not.toHaveBeenCalled()
    expect(businessState(db)).toEqual(before)
    // PRE_RESTORE alınmadı, işaret yazılmadı, geçici dosya kalmadı.
    expect(db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()).toBe(backupCount)
    expect(readRestoreMarker(dbPath)).toBeNull()
    expect(readdirSync(dir).filter((f) => f.startsWith('.restore-'))).toEqual([])
  })

  it('daha yeni sürümle alınmış yedek reddedilir', async () => {
    const raw = join(dir, 'yeni.raw.db')
    const d = new Database(raw)
    d.exec('CREATE TABLE SchemaMigration (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)')
    d.prepare("INSERT INTO SchemaMigration VALUES (?, 'x')").run(SCHEMA_VERSION + 1)
    d.close()
    const file = join(dir, 'yeni-surum.db.gz')
    writeFileSync(file, gzipSync(readFileSync(raw)))
    const before = businessState(db)

    const s = restoreService(() => Promise.resolve(file))
    const picked = await s.pickFile()
    if (picked.status !== 'picked') throw new Error('seçilmedi')
    await expect(s.restore({ source: 'file', token: picked.token })).rejects.toMatchObject({
      code: AppErrorCode.BACKUP_INVALID,
      message: expect.stringMatching(/daha yeni bir sürümle/) as unknown
    })
    expect(businessState(db)).toEqual(before)
  })
})
