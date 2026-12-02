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

const insert = (over: Record<string, unknown>): void => {
  const row = {
    direction: 'RECEIVED',
    kind: 'CHEQUE',
    document_number: '001',
    bank_name: 'Banka',
    bank_branch: null,
    issue_date: '2026-03-01',
    due_date: '2026-04-01',
    amount: 1_000,
    account_party_id: 1,
    status: 'PORTFOLIO',
    endorsed_party_id: null,
    cash_account_id: null,
    ...over
  }
  db.prepare(
    `INSERT INTO Cheque (direction, kind, document_number, bank_name, bank_branch, issue_date,
       due_date, amount, account_party_id, status, endorsed_party_id, cash_account_id)
     VALUES (@direction, @kind, @document_number, @bank_name, @bank_branch, @issue_date,
       @due_date, @amount, @account_party_id, @status, @endorsed_party_id, @cash_account_id)`
  ).run(row)
}

describe('migration 018: çek/senet', () => {
  it('eski cari ve nakit hareketleri korunur; çek bağı ve CHEQUE_* türleri kabul edilir', () => {
    const all = loadMigrations()
    runMigrations(db, all.slice(0, 17))
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 0)").run()
    db.prepare(
      `INSERT INTO AccountMovement (account_party_id, movement_type, debit_amount, credit_amount, date)
       VALUES (1, 'COLLECTION', 0, 500, '2026-03-01')`
    ).run()
    runMigrations(db, all)
    expect(
      db.prepare('SELECT movement_type AS t, credit_amount AS c FROM AccountMovement').all()
    ).toEqual([{ t: 'COLLECTION', c: 500 }])
    insert({})
    db.prepare(
      `INSERT INTO AccountMovement (account_party_id, cheque_id, movement_type, credit_amount, date)
       VALUES (1, 1, 'CHEQUE_RECEIVED', 1000, '2026-03-01')`
    ).run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date, cheque_id) VALUES (1, 'IN', 1000, '2026-04-01', 1)"
    ).run()
  })

  it('geçersiz yön/durum birleşimleri ve eksik zorunlu alanlar reddedilir', () => {
    runMigrations(db, loadMigrations())
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Müşteri', 'CUSTOMER')").run()
    db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 0)").run()
    expect(() => {
      insert({ status: 'PAID' }) // alınan çek "ödendi" olamaz
    }).toThrow()
    expect(() => {
      insert({ direction: 'ISSUED', status: 'COLLECTED', cash_account_id: 1 })
    }).toThrow()
    expect(() => {
      insert({ status: 'ENDORSED' }) // ciro edilen cari yok
    }).toThrow()
    expect(() => {
      insert({ status: 'COLLECTED' }) // tahsil hesabı yok
    }).toThrow()
    expect(() => {
      insert({ due_date: '2026-02-01' })
    }).toThrow()
    expect(() => {
      insert({ amount: 0 })
    }).toThrow()
    expect(() => {
      insert({ kind: 'NOTE' }) // senette banka bilgisi olmaz
    }).toThrow()
    expect(() => {
      insert({ kind: 'NOTE', bank_name: null })
    }).not.toThrow()
    expect(() => {
      insert({ document_number: '002', status: 'COLLECTED', cash_account_id: 1 })
    }).not.toThrow()
  })
})
