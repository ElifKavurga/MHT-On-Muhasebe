import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { ALLOW_NEGATIVE_STOCK_KEY } from '@shared/constants/settings'
import type { InvoiceFormInput } from '@shared/schemas/invoice'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { createIpcHandler } from '../ipc/handler'
import { SettingService } from './setting-service'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let service: InvoiceService
let settings: SettingService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 5)").run()
  const session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
  settings = new SettingService(db, session)
})
afterEach(() => {
  db.close()
})

const sale = (quantity: number): InvoiceFormInput => ({
  type: 'SALES',
  accountPartyId: 1,
  issueDate: '2026-02-01',
  items: [{ productId: 1, quantity, unitPrice: 1_000, vatRate: 20 }]
})
const stock = (): number =>
  (db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = 1').get() as { s: number }).s
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
const setAllow = (value: '0' | '1'): void => {
  settings.set({ key: ALLOW_NEGATIVE_STOCK_KEY, value })
}

describe('allow_negative_stock = 0 (varsayılan)', () => {
  it('ayar hiç yazılmamışken yetersiz stoklu satış VALIDATION_ERROR ile reddedilir', () => {
    try {
      service.create(sale(6))
      expect.unreachable()
    } catch (e) {
      expect((e as AppError).code).toBe(AppErrorCode.VALIDATION_ERROR)
      expect((e as AppError).fieldErrors).toHaveProperty(['items.0.quantity'])
    }
    expect(stock()).toBe(5)
    expect(count('Invoice')).toBe(0)
    expect(count('StockMovement')).toBe(0)
  })

  it('ayar açıkça 0 ise de reddedilir', () => {
    setAllow('0')
    expect(() => service.create(sale(6))).toThrow(AppError)
    expect(stock()).toBe(5)
  })

  it('izin verilip sonra tekrar kapatılırsa engel geri gelir', () => {
    setAllow('1')
    setAllow('0')
    expect(() => service.create(sale(6))).toThrow(AppError)
  })
})

describe('allow_negative_stock = 1', () => {
  beforeEach(() => {
    setAllow('1')
  })

  it('stok eksiye düşer, fatura ve OUT hareketi yazılır, cari borçlanır', () => {
    const invoice = service.create(sale(8))
    expect(invoice.status).toBe('ISSUED')
    expect(stock()).toBe(-3)
    const movement = db
      .prepare('SELECT type, quantity FROM StockMovement WHERE invoice_id = ?')
      .get(invoice.id)
    expect(movement).toEqual({ type: 'OUT', quantity: 8 })
    const party = db.prepare('SELECT borc_bakiye AS b FROM AccountParty WHERE id = 1').get() as {
      b: number
    }
    expect(party.b).toBe(invoice.grandTotal)
  })

  it('denetim kaydına stoğun eksiye düşerek satıldığı işlenir', () => {
    service.create(sale(8))
    const row = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'INVOICE_CREATE'")
      .get() as { details: string }
    expect(row.details).toContain('stok eksiye düşerek satıldı')
  })

  it('stoğu yeten satış normal kaydedilir ve denetim notu eklenmez', () => {
    service.create(sale(5))
    expect(stock()).toBe(0)
    const row = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'INVOICE_CREATE'")
      .get() as { details: string }
    expect(row.details).not.toContain('eksiye')
  })

  it('stok zaten eksiyken de satış yapılabilir', () => {
    service.create(sale(8))
    service.create(sale(2))
    expect(stock()).toBe(-5)
  })

  it('iptal eksi stoğu geri alır', () => {
    const invoice = service.create(sale(8))
    service.cancel({ id: invoice.id })
    expect(stock()).toBe(5)
  })
})

describe('ayar kaydı', () => {
  it('geçersiz değer reddedilir ve yazılmaz', () => {
    expect(() => settings.set({ key: ALLOW_NEGATIVE_STOCK_KEY, value: 'evet' })).toThrow(AppError)
    expect(settings.get({ key: ALLOW_NEGATIVE_STOCK_KEY }).value).toBeNull()
  })

  it('setting:set kanalı değeri doğrular', async () => {
    const set = createIpcHandler('setting:set', (r) => settings.set(r))
    const bad = await set({ key: ALLOW_NEGATIVE_STOCK_KEY, value: '2' })
    expect(bad.ok).toBe(false)
    const ok = await set({ key: ALLOW_NEGATIVE_STOCK_KEY, value: '1' })
    expect(ok.ok && ok.data.value).toBe('1')
  })
})
