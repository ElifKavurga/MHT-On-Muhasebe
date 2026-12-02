import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { InvoiceRepository, type InvoiceWrite } from './invoice-repository'

let db: Database.Database
let repo: InvoiceRepository

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name) VALUES ('Müşteri')").run()
  db.prepare("INSERT INTO Product (name, stock_quantity) VALUES ('Kalem', 10)").run()
  repo = new InvoiceRepository(db)
})
afterEach(() => {
  db.close()
})

const make = (patch: Partial<InvoiceWrite> = {}): InvoiceWrite => ({
  invoiceNumber: 'SAT-2026-0001',
  type: 'SALES',
  accountPartyId: 1,
  issueDate: '2026-11-06',
  dueDate: null,
  subtotal: 200,
  vatTotal: 40,
  discountTotal: 0,
  grandTotal: 240,
  status: 'ISSUED',
  description: null,
  items: [
    {
      productId: 1,
      quantity: 2,
      unitPrice: 100,
      vatRate: 20,
      discountAmount: 0,
      vatAmount: 40,
      lineTotal: 240
    }
  ],
  ...patch
})
const move = [
  {
    productId: 1,
    type: 'OUT' as const,
    quantity: 2,
    unitPrice: 100,
    date: '2026-11-06',
    description: null
  }
]

describe('createWithDetails / findByIdWithItems', () => {
  it('başlık, kalem ve hareketi yazar; kalemler ürün adıyla okunur', () => {
    const id = repo.createWithDetails(make(), move)
    const inv = repo.findByIdWithItems(id)
    expect(inv).toMatchObject({
      invoiceNumber: 'SAT-2026-0001',
      accountPartyName: 'Müşteri',
      grandTotal: 240
    })
    expect(inv?.items).toEqual([
      {
        id: 1,
        invoiceId: id,
        productId: 1,
        productName: 'Kalem',
        quantity: 2,
        unitPrice: 100,
        vatRate: 20,
        discountAmount: 0,
        vatAmount: 40,
        lineTotal: 240,
        sourceItemId: null,
        returnedQuantity: 0
      }
    ])
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM StockMovement WHERE invoice_id = ?').get(id)
    ).toEqual({ n: 1 })
  })

  it('olmayan fatura için null döner', () => {
    expect(repo.findByIdWithItems(5)).toBeNull()
  })

  it('tekrarlanan numara UNIQUE hatası verir', () => {
    repo.createWithDetails(make(), [])
    expect(() => repo.createWithDetails(make(), [])).toThrow(/UNIQUE/)
  })
})

describe('updateStatus', () => {
  it('durumu değiştirir; kayıt yoksa false', () => {
    const id = repo.createWithDetails(make({ status: 'DRAFT' }), [])
    expect(repo.updateStatus(id, 'CANCELLED')).toBe(true)
    expect(repo.findByIdWithItems(id)?.status).toBe('CANCELLED')
    expect(repo.updateStatus(99, 'CANCELLED')).toBe(false)
  })
})

describe('adjustStock / adjustPartyBalance', () => {
  it('artırır ve azaltır', () => {
    repo.adjustStock(1, -3)
    repo.adjustStock(1, 1)
    expect(db.prepare('SELECT stock_quantity AS s FROM Product').get()).toEqual({ s: 8 })
    repo.adjustPartyBalance(1, 'borc_bakiye', 500)
    repo.adjustPartyBalance(1, 'alacak_bakiye', 70)
    repo.adjustPartyBalance(1, 'borc_bakiye', -200)
    expect(db.prepare('SELECT borc_bakiye, alacak_bakiye FROM AccountParty').get()).toEqual({
      borc_bakiye: 300,
      alacak_bakiye: 70
    })
  })
})

describe('maxSequence', () => {
  it('yalnızca önekle eşleşen sayısal sonekleri sayar', () => {
    expect(repo.maxSequence('SAT-2026-')).toBe(0)
    repo.createWithDetails(make({ invoiceNumber: 'SAT-2026-0003' }), [])
    repo.createWithDetails(make({ invoiceNumber: 'SAT-2026-0012' }), [])
    repo.createWithDetails(make({ invoiceNumber: 'SAT-2026-ABC' }), [])
    repo.createWithDetails(make({ invoiceNumber: 'SAT-2027-0099' }), [])
    expect(repo.maxSequence('SAT-2026-')).toBe(12)
    expect(repo.maxSequence('ALS-2026-')).toBe(0)
  })
})

describe('list', () => {
  it('LIKE özel karakterleri düz metin sayılır', () => {
    repo.createWithDetails(make(), [])
    const base = { page: 1, pageSize: 10 }
    expect(repo.list({ ...base, search: '_' }).total).toBe(0)
    expect(repo.list({ ...base, search: 'SAT-2026' }).total).toBe(1)
    expect(repo.list({ ...base, search: 'müşteri' }).total).toBe(1)
  })
})
