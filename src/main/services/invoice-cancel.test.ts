import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { AppError } from '../errors/app-error'
import { InvoiceRepository } from '../repositories/invoice-repository'
import { InvoiceService } from './invoice-service'

let db: Database.Database
let session: SessionStore
let service: InvoiceService

const CUSTOMER = 1
const SUPPLIER = 2
const PRODUCT = 1

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri', 'CUSTOMER')
  party.run('Tedarikçi', 'SUPPLIER')
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 100)").run()
  session = new SessionStore()
  session.start(1, 'elif')
  service = new InvoiceService(db, session)
})
afterEach(() => {
  db.close()
})

type Create = Parameters<InvoiceService['create']>[0]
const sale = (quantity = 4): Create => ({
  type: 'SALES',
  accountPartyId: CUSTOMER,
  issueDate: '2026-03-02',
  items: [{ productId: PRODUCT, quantity, unitPrice: 8_000, vatRate: 20 }]
})
const purchase = (quantity = 6): Create => ({
  type: 'PURCHASE',
  accountPartyId: SUPPLIER,
  issueDate: '2026-03-01',
  items: [{ productId: PRODUCT, quantity, unitPrice: 5_000, vatRate: 20 }]
})

const stock = (): number =>
  (db.prepare('SELECT stock_quantity AS s FROM Product WHERE id = ?').get(PRODUCT) as { s: number })
    .s
const stockRows = (invoiceId: number): { type: string; quantity: number }[] =>
  db
    .prepare('SELECT type, quantity FROM StockMovement WHERE invoice_id = ? ORDER BY id')
    .all(invoiceId) as { type: string; quantity: number }[]
const accountRows = (
  invoiceId: number
): { movement_type: string; debit_amount: number; credit_amount: number }[] =>
  db
    .prepare(
      'SELECT movement_type, debit_amount, credit_amount FROM AccountMovement WHERE invoice_id = ? ORDER BY id'
    )
    .all(invoiceId) as { movement_type: string; debit_amount: number; credit_amount: number }[]
const partyBalance = (id: number): number => {
  const r = db
    .prepare('SELECT borc_bakiye AS b, alacak_bakiye AS a FROM AccountParty WHERE id = ?')
    .get(id) as { b: number; a: number }
  return r.b - r.a
}
const thrown = (fn: () => unknown): AppError => {
  try {
    fn()
  } catch (e) {
    return e as AppError
  }
  throw new Error('hata beklendi')
}

describe('onaylı satış faturası iptali', () => {
  it('ters stok girişi ve ters cari alacak kaydı yazar, stok ve bakiye eski haline döner', () => {
    const inv = service.create(sale(4))
    expect(stock()).toBe(96)
    expect(partyBalance(CUSTOMER)).toBe(inv.grandTotal)

    const cancelled = service.cancel({ id: inv.id })

    expect(cancelled.status).toBe('CANCELLED')
    expect(stockRows(inv.id)).toEqual([
      { type: 'OUT', quantity: 4 },
      { type: 'IN', quantity: 4 }
    ])
    expect(accountRows(inv.id)).toEqual([
      { movement_type: 'INVOICE_SALES', debit_amount: inv.grandTotal, credit_amount: 0 },
      { movement_type: 'CANCEL', debit_amount: 0, credit_amount: inv.grandTotal }
    ])
    expect(stock()).toBe(100)
    expect(partyBalance(CUSTOMER)).toBe(0)
  })

  it('ters hareketler eski hareketleri silmez veya değiştirmez', () => {
    const inv = service.create(sale(4))
    const before = db.prepare('SELECT * FROM StockMovement WHERE invoice_id = ?').all(inv.id)
    service.cancel({ id: inv.id })
    const after = db
      .prepare('SELECT * FROM StockMovement WHERE invoice_id = ? ORDER BY id')
      .all(inv.id)
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after).toHaveLength(before.length + 1)
  })
})

describe('onaylı alış faturası iptali', () => {
  it('ters stok çıkışı ve ters cari borç kaydı yazar', () => {
    const inv = service.create(purchase(6))
    expect(stock()).toBe(106)
    expect(partyBalance(SUPPLIER)).toBe(-inv.grandTotal)

    service.cancel({ id: inv.id })

    expect(stockRows(inv.id)).toEqual([
      { type: 'IN', quantity: 6 },
      { type: 'OUT', quantity: 6 }
    ])
    expect(accountRows(inv.id)[1]).toEqual({
      movement_type: 'CANCEL',
      debit_amount: inv.grandTotal,
      credit_amount: 0
    })
    expect(stock()).toBe(100)
    expect(partyBalance(SUPPLIER)).toBe(0)
  })
})

describe('atomiklik', () => {
  it('iptal ortada hata verirse ters kayıtların hiçbiri kalmaz', () => {
    const inv = service.create(sale(4))
    class Failing extends InvoiceRepository {
      override updateStatus(): boolean {
        throw new Error('zorlanmış hata')
      }
    }
    const failing = new InvoiceService(db, session, new Failing(db))

    expect(() => failing.cancel({ id: inv.id })).toThrow('zorlanmış hata')

    expect(service.getById({ id: inv.id }).status).toBe('ISSUED')
    expect(stockRows(inv.id)).toEqual([{ type: 'OUT', quantity: 4 }])
    expect(accountRows(inv.id)).toHaveLength(1)
    expect(stock()).toBe(96)
    expect(partyBalance(CUSTOMER)).toBe(inv.grandTotal)
  })
})

describe('fatura numarası', () => {
  it('iptal edilen numara korunur ve yeni faturaya verilmez', () => {
    const first = service.create(sale())
    service.cancel({ id: first.id })

    const second = service.create(sale())

    expect(first.invoiceNumber).toBe('SAT-2026-0001')
    expect(service.getById({ id: first.id }).invoiceNumber).toBe('SAT-2026-0001')
    expect(second.invoiceNumber).toBe('SAT-2026-0002')
  })

  it('iptal edilmiş faturanın numarası elle yeniden girilemez', () => {
    const first = service.create(sale())
    service.cancel({ id: first.id })
    expect(() =>
      service.create({ ...sale(), invoiceNumber: first.invoiceNumber ?? undefined })
    ).toThrow()
    expect(db.prepare('SELECT COUNT(*) AS n FROM Invoice').get()).toEqual({ n: 1 })
  })

  it('iptal sonrası durum CANCELLED kalır ve düzenlenemez', () => {
    const inv = service.create(sale())
    service.cancel({ id: inv.id })
    expect(service.getById({ id: inv.id }).status).toBe('CANCELLED')
    expect(() => service.updateDraft({ ...sale(), id: inv.id })).toThrow()
    expect(service.getById({ id: inv.id }).status).toBe('CANCELLED')
  })
})

describe('geçersiz iptaller', () => {
  it('zaten iptal edilmiş fatura tekrar iptal edilemez ve etki iki kez geri alınmaz', () => {
    const inv = service.create(sale(4))
    service.cancel({ id: inv.id })
    expect(thrown(() => service.cancel({ id: inv.id })).code).toBe(AppErrorCode.BUSINESS_RULE)
    expect(stock()).toBe(100)
    expect(stockRows(inv.id)).toHaveLength(2)
    expect(accountRows(inv.id)).toHaveLength(2)
  })

  it('taslak iptal edilebilir ama ters stok veya cari kaydı yazmaz', () => {
    const draft = service.createDraft(sale(4))
    expect(service.cancel({ id: draft.id }).status).toBe('CANCELLED')
    expect(stockRows(draft.id)).toEqual([])
    expect(accountRows(draft.id)).toEqual([])
    expect(stock()).toBe(100)
    expect(partyBalance(CUSTOMER)).toBe(0)
    // İptal edilen taslak da yeniden iptal edilemez.
    expect(thrown(() => service.cancel({ id: draft.id })).code).toBe(AppErrorCode.BUSINESS_RULE)
  })

  it('olmayan fatura bulunamadı hatası verir', () => {
    expect(thrown(() => service.cancel({ id: 999 })).code).toBe(AppErrorCode.NOT_FOUND)
  })
})

describe('oturum denetimi', () => {
  it('oturum yoksa iptal reddedilir ve fatura değişmez', () => {
    const inv = service.create(sale(4))
    session.end()
    expect(() => service.cancel({ id: inv.id })).toThrow(AppError)
    session.start(1, 'elif')
    expect(service.getById({ id: inv.id }).status).toBe('ISSUED')
    expect(stock()).toBe(96)
  })
})

describe('iptal tarihi', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('Türkiye saatine göredir: gece 00:30 iptali UTC önceki gün değil, o güne yazılır', () => {
    const id = service.create(sale()).id
    vi.useFakeTimers({ toFake: ['Date'] })
    // 31 Mart 21:30 UTC = 1 Nisan 00:30 Türkiye saati.
    vi.setSystemTime(new Date('2026-03-31T21:30:00Z'))
    service.cancel({ id })
    const dates = (sql: string): string[] =>
      (db.prepare(sql).all(id) as { date: string }[]).map((r) => r.date)
    expect(
      dates("SELECT date FROM AccountMovement WHERE invoice_id = ? AND movement_type = 'CANCEL'")
    ).toEqual(['2026-04-01'])
    expect(dates("SELECT date FROM StockMovement WHERE invoice_id = ? AND type = 'IN'")).toEqual([
      '2026-04-01'
    ])
  })
})
