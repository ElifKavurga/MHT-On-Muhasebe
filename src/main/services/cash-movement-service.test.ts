import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ipcContract } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { AccountMovementRepository } from '../repositories/account-movement-repository'
import { CashMovementRepository } from '../repositories/cash-movement-repository'
import { AccountMovementService } from './account-movement-service'
import { CashMovementService } from './cash-movement-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: CashMovementService
let invoices: InvoiceService

const PARTY = 1
const CASH = 1
const BANK = 2

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri A', 'BOTH')").run()
  const acc = db.prepare('INSERT INTO CashAccount (name, type, balance) VALUES (?, ?, ?)')
  acc.run('Ana kasa', 'CASH', 5_000)
  acc.run('Banka', 'BANK', 0)
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 1000)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new CashMovementService(db, session)
  invoices = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

const party = (): { borc_bakiye: number; alacak_bakiye: number } =>
  db.prepare('SELECT borc_bakiye, alacak_bakiye FROM AccountParty WHERE id = ?').get(PARTY) as {
    borc_bakiye: number
    alacak_bakiye: number
  }
const balance = (id: number): number =>
  (db.prepare('SELECT balance FROM CashAccount WHERE id = ?').get(id) as { balance: number })
    .balance
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

/** 12.000 kuruş (100 + %20 KDV) tutarında satış faturası: cari 12.000 borçlanır. */
const sale = (): void => {
  invoices.create({
    type: 'SALES',
    accountPartyId: PARTY,
    issueDate: '2026-02-01',
    items: [{ productId: 1, quantity: 1, unitPrice: 10_000, vatRate: 20 }]
  })
}

describe('tahsilat', () => {
  it('kasa girişi, kasa bakiyesi, cari hareketi ve cari borcu aynı anda güncellenir', () => {
    sale()
    const created = service.createCollection({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 4_000,
      date: '2026-02-02',
      description: 'Elden'
    })
    expect(created).toMatchObject({ type: 'IN', amount: 4_000, runningBalance: 9_000 })
    expect(balance(CASH)).toBe(9_000)
    expect(party()).toEqual({ borc_bakiye: 8_000, alacak_bakiye: 0 })
    const last = db
      .prepare('SELECT * FROM AccountMovement ORDER BY id DESC LIMIT 1')
      .get() as Record<string, unknown>
    expect(last).toMatchObject({
      movement_type: 'COLLECTION',
      debit_amount: 0,
      credit_amount: 4_000,
      cash_account_id: CASH,
      invoice_id: null
    })
  })

  it('borcu aşan tutar cari avansı (alacak bakiyesi) olur; net fark korunur', () => {
    sale()
    service.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 15_000 })
    expect(party()).toEqual({ borc_bakiye: 0, alacak_bakiye: 3_000 })
    const rows = new AccountMovementService(db, session).list({
      accountPartyId: PARTY,
      page: 1,
      pageSize: 10
    })
    expect(rows.items[0]?.runningBalance).toBe(-3_000)
  })

  it('tarih verilmezse bugün kullanılır, açıklama boşsa null kalır', () => {
    const created = service.createCollection({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 100
    })
    expect(created.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(created.description).toBeNull()
  })
})

describe('ödeme', () => {
  it('kasa çıkışı, kasa bakiyesi düşer ve cari alacağı azalır', () => {
    invoices.create({
      type: 'PURCHASE',
      accountPartyId: PARTY,
      issueDate: '2026-02-01',
      items: [{ productId: 1, quantity: 1, unitPrice: 10_000, vatRate: 20 }]
    })
    expect(party().alacak_bakiye).toBe(12_000)
    const created = service.createPayment({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 2_000
    })
    expect(created).toMatchObject({ type: 'OUT', runningBalance: 3_000 })
    expect(balance(CASH)).toBe(3_000)
    expect(party()).toEqual({ borc_bakiye: 0, alacak_bakiye: 10_000 })
    const last = db
      .prepare(
        'SELECT movement_type, debit_amount, credit_amount FROM AccountMovement ORDER BY id DESC LIMIT 1'
      )
      .get()
    expect(last).toEqual({ movement_type: 'PAYMENT', debit_amount: 2_000, credit_amount: 0 })
  })

  it('alacağı aşan ödeme borç bakiyesi olur; kasa eksiye düşebilir', () => {
    service.createPayment({ accountPartyId: PARTY, cashAccountId: BANK, amount: 700 })
    expect(party()).toEqual({ borc_bakiye: 700, alacak_bakiye: 0 })
    expect(balance(BANK)).toBe(-700)
  })
})

describe('doğrulama ve iş kuralları', () => {
  it('pasif hesap ve pasif cari reddedilir, hiçbir şey yazılmaz', () => {
    db.prepare('UPDATE CashAccount SET is_active = 0 WHERE id = ?').run(BANK)
    expect(() =>
      service.createCollection({ accountPartyId: PARTY, cashAccountId: BANK, amount: 100 })
    ).toThrow(AppError)
    db.prepare('UPDATE AccountParty SET is_active = 0 WHERE id = ?').run(PARTY)
    expect(() =>
      service.createPayment({ accountPartyId: PARTY, cashAccountId: CASH, amount: 100 })
    ).toThrow(AppError)
    expect(count('CashMovement')).toBe(0)
    expect(count('AccountMovement')).toBe(0)
  })

  it('olmayan cari/hesap VALIDATION_ERROR döner', () => {
    expect(() =>
      service.createCollection({ accountPartyId: 99, cashAccountId: CASH, amount: 100 })
    ).toThrow(/cari bulunamadı/)
    expect(() =>
      service.createCollection({ accountPartyId: PARTY, cashAccountId: 99, amount: 100 })
    ).toThrow(/hesabı bulunamadı/)
  })

  it('geçersiz tutar şemada reddedilir', () => {
    for (const amount of [0, -1, 1.5, 10_000_000_000_001]) {
      expect(() =>
        service.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount })
      ).toThrow()
    }
  })

  it('oturum yoksa işlem reddedilir', () => {
    session.end()
    expect(() =>
      service.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 100 })
    ).toThrow()
    expect(() => service.list({ cashAccountId: CASH, page: 1, pageSize: 10 })).toThrow()
  })

  it('denetim kaydı tutar ve cari adı içermez', () => {
    service.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 123_456 })
    service.createPayment({ accountPartyId: PARTY, cashAccountId: CASH, amount: 654_321 })
    const rows = db
      .prepare(
        "SELECT action, entity_type, details FROM AuditLog WHERE action IN ('COLLECTION_CREATE','PAYMENT_CREATE') ORDER BY id"
      )
      .all() as { action: string; entity_type: string; details: string }[]
    expect(rows.map((r) => r.action)).toEqual(['COLLECTION_CREATE', 'PAYMENT_CREATE'])
    expect(rows.every((r) => r.entity_type === 'CashMovement')).toBe(true)
    const text = JSON.stringify(rows)
    expect(text).not.toMatch(/123456|654321|1\.234|Müşteri/)
  })
})

describe('tek transaction', () => {
  it('cari hareketi yazılamazsa nakit hareketi, kasa ve cari bakiyesi geri alınır', () => {
    class Failing extends AccountMovementRepository {
      override create(): number {
        throw new Error('yazma hatası')
      }
    }
    const failing = new CashMovementService(
      db,
      session,
      new CashMovementRepository(db),
      new Failing(db)
    )
    expect(() =>
      failing.createCollection({ accountPartyId: PARTY, cashAccountId: CASH, amount: 500 })
    ).toThrow('yazma hatası')
    expect(count('CashMovement')).toBe(0)
    expect(balance(CASH)).toBe(5_000)
    expect(party()).toEqual({ borc_bakiye: 0, alacak_bakiye: 0 })
  })

  it('cari bakiyesi güncellenemezse hiçbir tablo değişmez', () => {
    class Failing extends CashMovementRepository {
      override settleParty(): void {
        throw new Error('bakiye hatası')
      }
    }
    const failing = new CashMovementService(db, session, new Failing(db))
    expect(() =>
      failing.createPayment({ accountPartyId: PARTY, cashAccountId: CASH, amount: 500 })
    ).toThrow('bakiye hatası')
    expect(count('CashMovement')).toBe(0)
    expect(count('AccountMovement')).toBe(0)
    expect(balance(CASH)).toBe(5_000)
  })
})

describe('liste ve yürüyen bakiye', () => {
  it('en yeni önce gelir; açılış bakiyesinden başlayan yürüyen bakiye sayfalamadan etkilenmez', () => {
    service.createCollection({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 1_000,
      date: '2026-03-01'
    })
    service.createPayment({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 400,
      date: '2026-03-02'
    })
    service.createCollection({
      accountPartyId: PARTY,
      cashAccountId: CASH,
      amount: 200,
      date: '2026-03-03'
    })
    const all = service.list({ cashAccountId: CASH, page: 1, pageSize: 10 })
    expect(all.total).toBe(3)
    expect(all.items.map((i) => i.runningBalance)).toEqual([5_800, 5_600, 6_000])
    expect(all.items[0]?.accountPartyName).toBe('Müşteri A')
    const second = service.list({ cashAccountId: CASH, page: 2, pageSize: 2 })
    expect(second.items.map((i) => i.runningBalance)).toEqual([6_000])
    expect(all.items[0]?.runningBalance).toBe(balance(CASH))
  })

  it('hareketsiz hesap boş liste, olmayan hesap NOT_FOUND döner', () => {
    expect(service.list({ cashAccountId: BANK, page: 1, pageSize: 10 })).toMatchObject({
      items: [],
      total: 0
    })
    try {
      service.list({ cashAccountId: 99, page: 1, pageSize: 10 })
      expect.unreachable()
    } catch (e) {
      expect((e as AppError).code).toBe(AppErrorCode.NOT_FOUND)
    }
  })
})

describe('IPC kanalları', () => {
  it('sözleşmede tanımlıdır', () => {
    expect(ipcContract).toHaveProperty('cash-movement:create-collection')
    expect(ipcContract).toHaveProperty('cash-movement:create-payment')
    expect(ipcContract).toHaveProperty('cash-movement:list')
  })

  it('create-collection, create-payment ve list doğrulanır ve yanıt verir', async () => {
    const collect = createIpcHandler('cash-movement:create-collection', (r) =>
      service.createCollection(r)
    )
    const pay = createIpcHandler('cash-movement:create-payment', (r) => service.createPayment(r))
    const list = createIpcHandler('cash-movement:list', (r) => service.list(r))
    const ok = await collect({ accountPartyId: PARTY, cashAccountId: CASH, amount: 100 })
    expect(ok.ok).toBe(true)
    const bad = await pay({ accountPartyId: PARTY, cashAccountId: CASH, amount: 0 })
    expect(bad.ok).toBe(false)
    const unknown = await pay({ accountPartyId: PARTY, cashAccountId: CASH, amount: 5, extra: 1 })
    expect(unknown.ok).toBe(false)
    const listed = await list({ cashAccountId: CASH })
    expect(listed.ok && listed.data.total).toBe(1)
  })
})
