import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
})
afterEach(() => {
  db.close()
})

describe('migration 016: iade faturası', () => {
  it('mevcut cari hareketleri tablo yeniden kurulurken korunur; yeni türler kabul edilir', () => {
    const all = loadMigrations()
    runMigrations(db, all.slice(0, 15))
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    db.prepare(
      `INSERT INTO AccountMovement (account_party_id, movement_type, debit_amount, credit_amount, date, description)
       VALUES (1, 'INVOICE_SALES', 500, 0, '2026-03-01', 'eski')`
    ).run()
    runMigrations(db, all)

    expect(
      db.prepare('SELECT id, movement_type, debit_amount, description FROM AccountMovement').all()
    ).toEqual([{ id: 1, movement_type: 'INVOICE_SALES', debit_amount: 500, description: 'eski' }])
    const insert = (type: string): void => {
      db.prepare(
        `INSERT INTO AccountMovement (account_party_id, movement_type, debit_amount, credit_amount, date)
         VALUES (1, ?, 0, 0, '2026-03-02')`
      ).run(type)
    }
    insert('RETURN_SALES')
    insert('RETURN_PURCHASE')
    expect(() => {
      insert('BAŞKA')
    }).toThrow()
    const indexes = db.prepare("SELECT name FROM pragma_index_list('AccountMovement')").all()
    expect(indexes.length).toBeGreaterThanOrEqual(3)
  })

  it('mevcut faturalar iade değildir; iade sütunları varsayılanla gelir', () => {
    const all = loadMigrations()
    runMigrations(db, all.slice(0, 15))
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    db.prepare(
      "INSERT INTO Invoice (invoice_number, type, account_party_id, issue_date) VALUES ('SAT-1', 'SALES', 1, '2026-03-01')"
    ).run()
    runMigrations(db, all)
    expect(db.prepare('SELECT is_return AS r, source_invoice_id AS s FROM Invoice').get()).toEqual({
      r: 0,
      s: null
    })
  })
})
