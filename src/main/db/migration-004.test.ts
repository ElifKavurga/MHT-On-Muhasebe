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
    `INSERT INTO CashAccount (${keys.join(', ')}) VALUES (${keys.map((k) => '@' + k).join(', ')})`
  ).run(fields)
}

describe('migration 004 (CashAccount)', () => {
  it('001–004 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 4)
    ).toEqual([1, 2, 3, 4])
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toContainEqual({
      name: 'CashAccount'
    })
  })

  it('003 e kadar olan veritabanına yalnızca 004 eklenir, mevcut veri korunur', () => {
    const upTo3 = new Database(':memory:')
    runMigrations(
      upTo3,
      loadMigrations().filter((m) => m.version <= 3)
    )
    upTo3.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
    upTo3.prepare("INSERT INTO AccountParty (name) VALUES ('Örnek')").run()
    runMigrations(upTo3, loadMigrations())
    expect(upTo3.prepare('SELECT COUNT(*) AS n FROM Product').get()).toEqual({ n: 1 })
    expect(upTo3.prepare('SELECT COUNT(*) AS n FROM AccountParty').get()).toEqual({ n: 1 })
    expect(upTo3.prepare('SELECT COUNT(*) AS n FROM CashAccount').get()).toEqual({ n: 0 })
    expect(() => {
      runMigrations(upTo3, loadMigrations())
    }).not.toThrow()
    upTo3.close()
  })

  it('varsayılanlar: tür CASH, bakiye 0, aktif, UTC zaman damgası', () => {
    insert({ name: 'Ana kasa' })
    const row = db.prepare('SELECT * FROM CashAccount').get() as Record<string, unknown>
    expect(row).toMatchObject({
      code: null,
      type: 'CASH',
      bank_name: null,
      iban: null,
      account_number: null,
      balance: 0,
      is_active: 1
    })
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('ad zorunludur', () => {
    expect(() => {
      insert({ code: 'KSA-0001' })
    }).toThrow(/NOT NULL/)
  })

  it('geçersiz türü reddeder, üç geçerli türü kabul eder', () => {
    expect(() => {
      insert({ name: 'X', type: 'OTHER' })
    }).toThrow(/CHECK/)
    for (const type of ['CASH', 'BANK', 'POS']) insert({ name: type, type })
  })

  it('kod benzersizdir; boş (NULL) kodlar çakışmaz', () => {
    insert({ name: 'A', code: 'KSA-0001' })
    expect(() => {
      insert({ name: 'B', code: 'KSA-0001' })
    }).toThrow(/UNIQUE/)
    insert({ name: 'C' })
    insert({ name: 'D' })
  })

  it('bakiye negatif olabilir (eksi bakiyeli banka hesabı)', () => {
    insert({ name: 'Banka', type: 'BANK', balance: -125_050 })
    expect(db.prepare('SELECT balance FROM CashAccount').get()).toEqual({ balance: -125_050 })
  })

  it('aktiflik yalnızca 0 veya 1 olabilir', () => {
    expect(() => {
      insert({ name: 'X', is_active: 2 })
    }).toThrow(/CHECK/)
  })
})
