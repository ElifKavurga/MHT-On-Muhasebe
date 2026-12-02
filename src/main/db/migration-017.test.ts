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

describe('migration 017: fatura dışı gelir/gider', () => {
  it('eski nakit hareketleri korunur; yeni kayıt ve bağ çalışır', () => {
    const all = loadMigrations()
    runMigrations(db, all.slice(0, 16))
    db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 0)").run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date) VALUES (1, 'IN', 100, '2026-03-01')"
    ).run()
    runMigrations(db, all)

    const old = db.prepare('SELECT income_expense_id AS link FROM CashMovement').get() as {
      link: number | null
    }
    expect(old.link).toBeNull()

    db.prepare(
      "INSERT INTO IncomeExpense (type, category, amount, date, cash_account_id) VALUES ('EXPENSE', 'Kira', 5000, '2026-03-02', 1)"
    ).run()
    db.prepare(
      "INSERT INTO CashMovement (cash_account_id, type, amount, date, income_expense_id) VALUES (1, 'OUT', 5000, '2026-03-02', 1)"
    ).run()
    const row = db.prepare('SELECT status FROM IncomeExpense WHERE id = 1').get() as {
      status: string
    }
    expect(row.status).toBe('ISSUED')
  })

  it('geçersiz tür, sıfır tutar, bilinmeyen hesap ve geçersiz durum reddedilir', () => {
    runMigrations(db, loadMigrations())
    db.prepare("INSERT INTO CashAccount (name, type, balance) VALUES ('Kasa', 'CASH', 0)").run()
    const insert = (type: string, amount: number, account: number, status = 'ISSUED'): void => {
      db.prepare(
        'INSERT INTO IncomeExpense (type, category, amount, date, cash_account_id, status) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(type, 'Kira', amount, '2026-03-02', account, status)
    }
    expect(() => {
      insert('OTHER', 100, 1)
    }).toThrow()
    expect(() => {
      insert('INCOME', 0, 1)
    }).toThrow()
    expect(() => {
      insert('INCOME', 100, 99)
    }).toThrow()
    expect(() => {
      insert('INCOME', 100, 1, 'DELETED')
    }).toThrow()
    expect(() => {
      insert('INCOME', 100, 1)
    }).not.toThrow()
  })
})
