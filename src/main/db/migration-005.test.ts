import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from './migrations-loader'
import { runMigrations } from './migration-runner'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO AccountParty (name) VALUES ('Müşteri')").run()
  db.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
})
afterEach(() => {
  db.close()
})

const insert = (table: string, fields: Record<string, unknown>): number => {
  const keys = Object.keys(fields)
  return Number(
    db
      .prepare(
        `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((k) => '@' + k).join(', ')})`
      )
      .run(fields).lastInsertRowid
  )
}

const invoice = (extra: Record<string, unknown> = {}): number =>
  insert('Invoice', { type: 'SALES', account_party_id: 1, issue_date: '2026-11-06', ...extra })

const item = (extra: Record<string, unknown> = {}): number =>
  insert('InvoiceItem', {
    invoice_id: 1,
    product_id: 1,
    quantity: 2,
    unit_price: 10_000,
    vat_rate: 20,
    vat_amount: 4_000,
    line_total: 24_000,
    ...extra
  })

describe('migration 005 (Invoice, InvoiceItem, StockMovement)', () => {
  it('001–005 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 5)
    ).toEqual([1, 2, 3, 4, 5])
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    for (const name of ['Invoice', 'InvoiceItem', 'StockMovement']) {
      expect(tables).toContainEqual({ name })
    }
  })

  it('004 e kadar olan veritabanına yalnızca 005 eklenir, mevcut veri korunur', () => {
    const upTo4 = new Database(':memory:')
    runMigrations(
      upTo4,
      loadMigrations().filter((m) => m.version <= 4)
    )
    upTo4.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
    upTo4.prepare("INSERT INTO AccountParty (name) VALUES ('Örnek')").run()
    upTo4.prepare("INSERT INTO CashAccount (name) VALUES ('Kasa')").run()
    runMigrations(upTo4, loadMigrations())
    for (const t of ['Product', 'AccountParty', 'CashAccount']) {
      expect(upTo4.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).toEqual({ n: 1 })
    }
    expect(upTo4.prepare('SELECT COUNT(*) AS n FROM Invoice').get()).toEqual({ n: 0 })
    expect(() => {
      runMigrations(upTo4, loadMigrations())
    }).not.toThrow()
    upTo4.close()
  })

  it('fatura varsayılanları: ISSUED, toplamlar 0, aktif, UTC zaman damgası', () => {
    invoice()
    const row = db.prepare('SELECT * FROM Invoice').get() as Record<string, unknown>
    expect(row).toMatchObject({
      invoice_number: null,
      status: 'ISSUED',
      subtotal: 0,
      vat_total: 0,
      grand_total: 0,
      due_date: null,
      is_active: 1
    })
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('fatura numarası benzersizdir; boş (NULL) numaralar çakışmaz', () => {
    invoice({ invoice_number: 'FAT-2026-0001' })
    expect(() => invoice({ invoice_number: 'FAT-2026-0001' })).toThrow(/UNIQUE/)
    invoice()
    invoice()
  })

  it('tür ve durum yalnızca tanımlı değerleri kabul eder', () => {
    expect(() => invoice({ type: 'OTHER' })).toThrow(/CHECK/)
    expect(() => invoice({ status: 'PAID' })).toThrow(/CHECK/)
    for (const status of ['DRAFT', 'ISSUED', 'CANCELLED']) invoice({ status })
    invoice({ type: 'PURCHASE' })
  })

  it('cari, tür ve tarih zorunludur; olmayan cari reddedilir', () => {
    expect(() => insert('Invoice', { type: 'SALES', issue_date: '2026-11-06' })).toThrow(/NOT NULL/)
    expect(() => insert('Invoice', { account_party_id: 1, issue_date: '2026-11-06' })).toThrow(
      /NOT NULL/
    )
    expect(() => insert('Invoice', { type: 'SALES', account_party_id: 1 })).toThrow(/NOT NULL/)
    expect(() => invoice({ account_party_id: 999 })).toThrow(/FOREIGN KEY/)
  })

  it('negatif toplam reddedilir', () => {
    expect(() => invoice({ grand_total: -1 })).toThrow(/CHECK/)
  })

  it('kalem kaydedilir; fatura ve ürün zorunlu, olmayanlar reddedilir', () => {
    invoice()
    item()
    expect(db.prepare('SELECT COUNT(*) AS n FROM InvoiceItem').get()).toEqual({ n: 1 })
    expect(() => item({ invoice_id: 99 })).toThrow(/FOREIGN KEY/)
    expect(() => item({ product_id: 99 })).toThrow(/FOREIGN KEY/)
    expect(() => item({ product_id: null })).toThrow(/NOT NULL/)
  })

  it('kalemde miktar >= 1, tutarlar negatif olamaz, KDV oranı tanımlı olmalı', () => {
    invoice()
    expect(() => item({ quantity: 0 })).toThrow(/CHECK/)
    expect(() => item({ unit_price: -1 })).toThrow(/CHECK/)
    expect(() => item({ vat_amount: -1 })).toThrow(/CHECK/)
    expect(() => item({ line_total: -1 })).toThrow(/CHECK/)
    expect(() => item({ vat_rate: 18 })).toThrow(/CHECK/)
  })

  it('stok hareketi: fatura bağlantısı isteğe bağlı, tür IN/OUT', () => {
    invoice()
    const base = { product_id: 1, quantity: 5, unit_price: 1_000, date: '2026-11-06' }
    insert('StockMovement', { ...base, type: 'IN' })
    insert('StockMovement', { ...base, type: 'OUT', invoice_id: 1 })
    expect(() => insert('StockMovement', { ...base, type: 'MOVE' })).toThrow(/CHECK/)
    expect(() => insert('StockMovement', { ...base, type: 'IN', invoice_id: 99 })).toThrow(
      /FOREIGN KEY/
    )
    expect(() => insert('StockMovement', { ...base, type: 'IN', quantity: 0 })).toThrow(/CHECK/)
    expect(() => insert('StockMovement', { ...base, type: 'IN', product_id: 99 })).toThrow(
      /FOREIGN KEY/
    )
    const row = db.prepare('SELECT created_at FROM StockMovement').get() as { created_at: string }
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('indeksler tanımlıdır', () => {
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]
    ).map((r) => r.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'idx_invoice_account_party',
        'idx_invoice_item_invoice',
        'idx_invoice_item_product',
        'idx_stock_movement_product',
        'idx_stock_movement_invoice'
      ])
    )
  })
})
