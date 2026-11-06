import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  db.prepare("INSERT INTO CashAccount (name, type) VALUES ('Kasa', 'CASH')").run()
  db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Cari', 'CUSTOMER')").run()
})
afterEach(() => {
  db.close()
})

const insert = (
  over: Partial<{ cash: number | null; party: number | null; type: string; amount: number }> = {}
): void => {
  const v = { cash: 1, party: 1, type: 'IN', amount: 100, ...over }
  db.prepare(
    `INSERT INTO CashMovement (cash_account_id, account_party_id, type, amount, date, created_at)
     VALUES (?, ?, ?, ?, '2026-01-01', '2026-01-01T00:00:00Z')`
  ).run(v.cash, v.party, v.type, v.amount)
}

describe('migration 008: CashMovement', () => {
  it('001-007 üzerine hatasız uygulanır ve tablo ile indeksler oluşur', () => {
    const versions = db.prepare('SELECT COUNT(*) AS n FROM sqlite_master').get() as { n: number }
    expect(versions.n).toBeGreaterThan(0)
    const indexes = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='CashMovement'")
        .all() as {
        name: string
      }[]
    ).map((r) => r.name)
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_cash_movement_account',
        'idx_cash_movement_party',
        'idx_cash_movement_date'
      ])
    )
  })

  it('geçerli giriş ve çıkış kaydedilir; cari boş olabilir', () => {
    insert()
    insert({ type: 'OUT', party: null })
    expect(db.prepare('SELECT COUNT(*) AS n FROM CashMovement').get()).toEqual({ n: 2 })
  })

  it('geçersiz tür, sıfır/negatif tutar ve olmayan hesap reddedilir', () => {
    expect(() => {
      insert({ type: 'X' })
    }).toThrow()
    expect(() => {
      insert({ amount: 0 })
    }).toThrow()
    expect(() => {
      insert({ amount: -5 })
    }).toThrow()
    expect(() => {
      insert({ cash: 99 })
    }).toThrow()
    expect(() => {
      insert({ party: 99 })
    }).toThrow()
  })

  it('hesap zorunludur', () => {
    expect(() => {
      insert({ cash: null })
    }).toThrow()
  })
})
