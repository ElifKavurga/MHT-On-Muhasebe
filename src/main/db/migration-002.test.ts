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
    `INSERT INTO AccountParty (${keys.join(', ')}) VALUES (${keys.map((k) => '@' + k).join(', ')})`
  ).run(fields)
}

describe('migration 002 (AccountParty)', () => {
  it('001 ve 002 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 2)
    ).toEqual([1, 2])
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    expect(tables).toContainEqual({ name: 'AccountParty' })
  })

  it('yeniden çalıştırmak hata vermez', () => {
    expect(() => {
      runMigrations(db, loadMigrations())
    }).not.toThrow()
  })

  it('varsayılanlar: tür müşteri, bakiyeler 0, aktif, UTC zaman damgası', () => {
    insert({ name: 'Örnek' })
    const row = db.prepare('SELECT * FROM AccountParty').get() as Record<string, unknown>
    expect(row).toMatchObject({
      type: 'CUSTOMER',
      alacak_bakiye: 0,
      borc_bakiye: 0,
      is_active: 1,
      payment_term_days: 0,
      credit_limit: 0,
      code: null
    })
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('ad zorunludur', () => {
    expect(() => {
      insert({ code: 'CARI-001' })
    }).toThrow(/NOT NULL/)
  })

  it('geçersiz türü reddeder', () => {
    expect(() => {
      insert({ name: 'X', type: 'OTHER' })
    }).toThrow(/CHECK/)
    for (const type of ['CUSTOMER', 'SUPPLIER', 'BOTH']) insert({ name: type, type })
  })

  it('kod benzersizdir; boş (NULL) kodlar çakışmaz', () => {
    insert({ name: 'A', code: 'CARI-001' })
    expect(() => {
      insert({ name: 'B', code: 'CARI-001' })
    }).toThrow(/UNIQUE/)
    insert({ name: 'C' })
    insert({ name: 'D' })
  })

  it('negatif vade ve kredi limitini reddeder', () => {
    expect(() => {
      insert({ name: 'X', payment_term_days: -1 })
    }).toThrow(/CHECK/)
    expect(() => {
      insert({ name: 'X', credit_limit: -1 })
    }).toThrow(/CHECK/)
  })
})
