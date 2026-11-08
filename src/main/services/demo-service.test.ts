import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementService } from './account-movement-service'
import { DashboardService } from './dashboard-service'
import { DemoService } from './demo-service'
import { InvoiceService } from './invoice-service'
import { ReportService } from './report-service'

let db: Database.Database
let session: SessionStore
let demo: DemoService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  session = new SessionStore()
  session.start(1, 'elif')
  demo = new DemoService(db, session, () => true)
})
afterEach(() => {
  db.close()
})

const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('örnek veri yükleme', () => {
  it('istenen kayıtları oluşturur', () => {
    expect(demo.seedData()).toEqual({
      accountParties: 3,
      products: 3,
      cashAccounts: 2,
      issuedInvoices: 2,
      draftInvoices: 1,
      cashMovements: 3
    })
    expect(count('AccountParty')).toBe(3)
    expect(count('Product')).toBe(3)
    expect(count('CashAccount')).toBe(2)
    expect(count('Invoice')).toBe(3)
  })

  it('adlar ve türler beklenen gibidir', () => {
    demo.seedData()
    const names = (
      db.prepare('SELECT name, type FROM AccountParty ORDER BY id').all() as {
        name: string
        type: string
      }[]
    ).map((r) => `${r.name}|${r.type}`)
    expect(names).toEqual([
      'Yılmaz Teknoloji A.Ş.|CUSTOMER',
      'Kaya Lojistik ve Ticaret Ltd. Şti.|CUSTOMER',
      'Anadolu Elektronik Sanayi A.Ş.|SUPPLIER'
    ])
    const accounts = (
      db.prepare('SELECT name FROM CashAccount ORDER BY id').all() as { name: string }[]
    ).map((r) => r.name)
    expect(accounts).toEqual(['Merkez TL Kasası', 'İş Bankası Ticari Hesap'])
  })

  it('stok hareketlerle tutarlıdır', () => {
    demo.seedData()
    const stock = Object.fromEntries(
      (
        db
          .prepare('SELECT name, stock_quantity AS q, critical_stock_level AS c FROM Product')
          .all() as {
          name: string
          q: number
          c: number
        }[]
      ).map((r) => [r.name, r])
    )
    expect(stock['Dizüstü Bilgisayar (Pro 15 inc)']?.q).toBe(8)
    expect(stock['Mekanik Klavye (RGB)']?.q).toBe(15)
    expect(stock['Kablosuz Optik Fare']?.q).toBe(30)
    expect(stock['Kablosuz Optik Fare']?.c).toBe(15)
    // Her ürünün stoğu giriş - çıkış hareketlerine eşittir.
    const mismatches = db
      .prepare(
        `SELECT p.id FROM Product p WHERE p.stock_quantity !=
           COALESCE((SELECT SUM(CASE type WHEN 'IN' THEN quantity ELSE -quantity END)
                     FROM StockMovement WHERE product_id = p.id), 0)`
      )
      .all()
    expect(mismatches).toEqual([])
  })

  it('faturalar onaylı ve taslak durumundadır', () => {
    demo.seedData()
    const byStatus = Object.fromEntries(
      (
        db.prepare('SELECT status, COUNT(*) AS n FROM Invoice GROUP BY status').all() as {
          status: string
          n: number
        }[]
      ).map((r) => [r.status, r.n])
    )
    expect(byStatus).toEqual({ ISSUED: 2, DRAFT: 1 })
  })

  it('kasa bakiyeleri, cari bakiyeler ve özetler hareketlerle tutarlıdır', () => {
    demo.seedData()
    const cashBalanceMismatch = db
      .prepare(
        `SELECT a.id FROM CashAccount a WHERE a.balance !=
           COALESCE((SELECT SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END)
                     FROM CashMovement WHERE cash_account_id = a.id), 0)`
      )
      .all()
    expect(cashBalanceMismatch).toEqual([])
    const partyMismatch = db
      .prepare(
        `SELECT p.id FROM AccountParty p WHERE p.borc_bakiye - p.alacak_bakiye !=
           COALESCE((SELECT SUM(debit_amount - credit_amount)
                     FROM AccountMovement WHERE account_party_id = p.id), 0)`
      )
      .all()
    expect(partyMismatch).toEqual([])

    const summary = new DashboardService(db, session).getSummaryStats()
    expect(summary.totalSales).toBeGreaterThan(0)
    expect(summary.totalPurchases).toBeGreaterThan(0)
    expect(summary.totalReceivable).toBeGreaterThan(0)
    expect(summary.totalPayable).toBeGreaterThan(0)
  })

  it('tahsilat raporda görünür, Yılmaz faturası kısmi ödenmiştir', () => {
    demo.seedData()
    const report = new ReportService(db, session).getProfitLossReport({
      startDate: '2000-01-01',
      endDate: '2099-12-31'
    })
    expect(report.totalCollections).toBe(2_000_000)
    expect(report.totalPayments).toBe(0)
    const detail = new AccountMovementService(db, session).getAccountPartyDetailWithSummary({
      accountPartyId: 1
    })
    expect(detail.openInvoices).toHaveLength(1)
    expect(detail.openInvoices[0]?.paymentStatus).toBe('PARTIAL')
    const invoice = new InvoiceService(db, session).getById({ id: detail.openInvoices[0]?.id ?? 0 })
    expect(invoice.remainingAmount).toBe(detail.openInvoices[0]?.remainingAmount)
  })
})

describe('kasa hesapları ve virman', () => {
  it('açılış bakiyesi ve virman sonrası bakiyeler beklenen gibidir', () => {
    demo.seedData()
    const balances = Object.fromEntries(
      (
        db.prepare('SELECT name, balance FROM CashAccount').all() as {
          name: string
          balance: number
        }[]
      ).map((r) => [r.name, r.balance])
    )
    // Kasa: 25.000 - 5.000 virman. Banka: 120.000 + 20.000 tahsilat + 5.000 virman.
    expect(balances['Merkez TL Kasası']).toBe(2_000_000)
    expect(balances['İş Bankası Ticari Hesap']).toBe(14_500_000)
  })

  it('ürün kodları ve kritik stok seviyeleri istenen gibidir', () => {
    demo.seedData()
    const rows = db
      .prepare('SELECT code, critical_stock_level AS c FROM Product ORDER BY id')
      .all() as { code: string; c: number }[]
    expect(rows).toEqual([
      { code: 'PRD-001', c: 5 },
      { code: 'PRD-002', c: 10 },
      { code: 'PRD-003', c: 15 }
    ])
  })
})

describe('sıfırla ve yükle', () => {
  it('dolu veritabanını temizleyip örnek veriyi yükler, kullanıcı ve ayarlar korunur', () => {
    db.prepare("INSERT INTO User (username, password_hash) VALUES ('elif', 'x')").run()
    db.prepare("INSERT INTO Setting (key, value) VALUES ('k', 'v')").run()
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Gerçek Müşteri', 'CUSTOMER')").run()
    expect(demo.resetAndSeed()).toEqual({
      accountParties: 3,
      products: 3,
      cashAccounts: 2,
      issuedInvoices: 2,
      draftInvoices: 1,
      cashMovements: 3
    })
    expect(count('AccountParty')).toBe(3)
    expect(count('User')).toBe(1)
    expect(count('Setting')).toBe(1)
    const names = db.prepare('SELECT name FROM AccountParty').all() as { name: string }[]
    expect(names.map((n) => n.name)).not.toContain('Gerçek Müşteri')
  })

  it('art arda çalıştırılınca aynı sonucu verir ve numaralar yeniden başlar', () => {
    const first = demo.resetAndSeed()
    const second = demo.resetAndSeed()
    expect(second).toEqual(first)
    for (const t of ['AccountParty', 'Product', 'CashAccount', 'Invoice']) {
      expect(count(t)).toBe(t === 'CashAccount' ? 2 : t === 'Invoice' ? 3 : 3)
    }
    const ids = db.prepare('SELECT MIN(id) AS m FROM Invoice').get() as { m: number }
    expect(ids.m).toBe(1)
    const numbers = db
      .prepare("SELECT invoice_number AS n FROM Invoice WHERE status = 'ISSUED' ORDER BY id")
      .all() as { n: string }[]
    expect(numbers.map((x) => x.n.slice(-4))).toEqual(['0001', '0001'])
  })

  it('mevcut kayıt olsa da ikinci yükleme tabloları çoğaltmaz', () => {
    demo.resetAndSeed()
    demo.resetAndSeed()
    expect(count('Invoice')).toBe(3)
    expect(count('AccountParty')).toBe(3)
  })

  it('hata olursa eski veri geri gelir (tek transaction)', () => {
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Gerçek Müşteri', 'CUSTOMER')").run()
    db.exec(
      "CREATE TRIGGER fail_cash BEFORE INSERT ON CashMovement BEGIN SELECT RAISE(ABORT, 'zorlanmış'); END"
    )
    expect(() => demo.resetAndSeed()).toThrow()
    expect(count('AccountParty')).toBe(1)
    expect(count('Product')).toBe(0)
  })

  it('kapalıyken ve oturumsuz reddedilir, veri silinmez', () => {
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Gerçek Müşteri', 'CUSTOMER')").run()
    expect(() => new DemoService(db, session, () => false).resetAndSeed()).toThrow(AppError)
    session.end()
    expect(() => demo.resetAndSeed()).toThrow(AppError)
    expect(count('AccountParty')).toBe(1)
  })

  it('demo:reset-and-seed kanalı sayıları döner ve istekte yük kabul etmez', async () => {
    const run = createIpcHandler('demo:reset-and-seed', () => demo.resetAndSeed())
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(await run(undefined)).toMatchObject({ ok: true, data: { products: 3 } })
  })
})

describe('korumalar', () => {
  it('kapalıyken yükleme reddedilir ve hiçbir şey yazılmaz', () => {
    const off = new DemoService(db, session, () => false)
    expect(() => off.seedData()).toThrow(AppError)
    expect(count('AccountParty')).toBe(0)
  })

  it('dolu veritabanına yüklemez, mevcut kayıtlar korunur', () => {
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Gerçek Müşteri', 'CUSTOMER')").run()
    expect(() => demo.seedData()).toThrow(AppError)
    expect(count('AccountParty')).toBe(1)
    expect(count('Product')).toBe(0)
  })

  it('ikinci kez yükleme reddedilir', () => {
    demo.seedData()
    expect(() => demo.seedData()).toThrow(AppError)
    expect(count('AccountParty')).toBe(3)
  })

  it('oturum yoksa reddeder', () => {
    session.end()
    expect(() => demo.seedData()).toThrow(AppError)
  })

  it('ortada hata olursa tamamı geri alınır', () => {
    // Tedarikçi vergi numarası çakışması gibi bir hata yerine, ürün tablosunu kilitleyerek zorlanır.
    db.exec(
      "CREATE TRIGGER fail_cash BEFORE INSERT ON CashMovement BEGIN SELECT RAISE(ABORT, 'zorlanmış'); END"
    )
    expect(() => demo.seedData()).toThrow()
    for (const table of ['AccountParty', 'Product', 'CashAccount', 'Invoice', 'CashMovement']) {
      expect(count(table)).toBe(0)
    }
  })
})

describe('demo:seed-data kanalı', () => {
  it('açıkken sayıları döner, istekte yük kabul etmez', async () => {
    const run = createIpcHandler('demo:seed-data', () => demo.seedData())
    expect(await run({ x: 1 })).toMatchObject({ ok: false, code: AppErrorCode.VALIDATION_ERROR })
    expect(await run(undefined)).toMatchObject({ ok: true, data: { accountParties: 3 } })
  })

  it('kapalıyken BUSINESS_RULE döner', async () => {
    const off = new DemoService(db, session, () => false)
    const run = createIpcHandler('demo:seed-data', () => off.seedData())
    expect(await run(undefined)).toMatchObject({ ok: false, code: AppErrorCode.BUSINESS_RULE })
  })
})
