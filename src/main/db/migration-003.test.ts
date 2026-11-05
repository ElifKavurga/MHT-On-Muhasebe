import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadMigrations } from './migrations-loader'
import { runMigrations } from './migration-runner'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
})
afterEach(() => {
  db.close()
})

const insert = (fields: Record<string, unknown>): void => {
  const keys = Object.keys(fields)
  db.prepare(
    `INSERT INTO Product (${keys.join(', ')}) VALUES (${keys.map((k) => '@' + k).join(', ')})`
  ).run(fields)
}

describe('migration 003 (Product)', () => {
  it('001, 002 ve 003 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 3)
    ).toEqual([1, 2, 3])
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toContainEqual({
      name: 'Product'
    })
  })

  it('mevcut veritabanına yalnızca bekleyen 003 eklenir, yeniden çalıştırmak hata vermez', () => {
    const upTo2 = new Database(':memory:')
    runMigrations(
      upTo2,
      loadMigrations().filter((m) => m.version <= 2)
    )
    upTo2.prepare("INSERT INTO AccountParty (name) VALUES ('Örnek')").run()
    runMigrations(upTo2, loadMigrations())
    expect(upTo2.prepare('SELECT COUNT(*) AS n FROM AccountParty').get()).toEqual({ n: 1 })
    expect(upTo2.prepare('SELECT COUNT(*) AS n FROM Product').get()).toEqual({ n: 0 })
    expect(() => {
      runMigrations(upTo2, loadMigrations())
    }).not.toThrow()
    upTo2.close()
  })

  it('varsayılanlar: ADET, KDV 20, fiyat/stok/eşik 0, aktif, UTC zaman damgası', () => {
    insert({ name: 'Kalem' })
    const row = db.prepare('SELECT * FROM Product').get() as Record<string, unknown>
    expect(row).toMatchObject({
      code: null,
      barcode: null,
      unit: 'ADET',
      vat_rate: 20,
      purchase_price: 0,
      sale_price: 0,
      stock_quantity: 0,
      critical_stock_level: 0,
      is_active: 1
    })
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('ad zorunludur', () => {
    expect(() => {
      insert({ code: 'STK-0001' })
    }).toThrow(/NOT NULL/)
  })

  it('kod ve barkod benzersizdir; boş (NULL) değerler çakışmaz', () => {
    insert({ name: 'A', code: 'STK-0001', barcode: '8690000000017' })
    expect(() => {
      insert({ name: 'B', code: 'STK-0001' })
    }).toThrow(/UNIQUE/)
    expect(() => {
      insert({ name: 'C', barcode: '8690000000017' })
    }).toThrow(/UNIQUE/)
    insert({ name: 'D' })
    insert({ name: 'E' })
  })

  it('yalnızca tanımlı KDV oranlarını kabul eder', () => {
    for (const vat_rate of [0, 1, 10, 20]) insert({ name: `K${String(vat_rate)}`, vat_rate })
    expect(() => {
      insert({ name: 'X', vat_rate: 18 })
    }).toThrow(/CHECK/)
  })

  it('negatif fiyat ve kritik eşiği reddeder', () => {
    for (const patch of [
      { purchase_price: -1 },
      { sale_price: -1 },
      { critical_stock_level: -1 }
    ]) {
      expect(() => {
        insert({ name: 'X', ...patch })
      }).toThrow(/CHECK/)
    }
  })
})
