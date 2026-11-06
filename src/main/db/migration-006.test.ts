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

const invoice = (discountTotal?: number): void => {
  if (discountTotal === undefined) {
    db.prepare(
      "INSERT INTO Invoice (type, account_party_id, issue_date) VALUES ('SALES', 1, '2026-11-06')"
    ).run()
  } else {
    db.prepare(
      "INSERT INTO Invoice (type, account_party_id, issue_date, discount_total) VALUES ('SALES', 1, '2026-11-06', ?)"
    ).run(discountTotal)
  }
}

const item = (discount?: number): void => {
  const base =
    'INSERT INTO InvoiceItem (invoice_id, product_id, quantity, unit_price, vat_rate, vat_amount, line_total'
  if (discount === undefined) {
    db.prepare(`${base}) VALUES (1, 1, 1, 100, 20, 20, 120)`).run()
  } else {
    db.prepare(`${base}, discount_amount) VALUES (1, 1, 1, 100, 20, 20, 120, ?)`).run(discount)
  }
}

describe('migration 006 (iskonto)', () => {
  it('001–006 sırayla uygulanır', () => {
    expect(
      loadMigrations()
        .map((m) => m.version)
        .slice(0, 6)
    ).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('005 e kadar olan veritabanına yalnızca 006 eklenir; mevcut kayıtlar iskontosuz (0) kalır', () => {
    const upTo5 = new Database(':memory:')
    upTo5.pragma('foreign_keys = ON')
    runMigrations(
      upTo5,
      loadMigrations().filter((m) => m.version <= 5)
    )
    upTo5.prepare("INSERT INTO AccountParty (name) VALUES ('Örnek')").run()
    upTo5.prepare("INSERT INTO Product (name) VALUES ('Kalem')").run()
    upTo5
      .prepare(
        "INSERT INTO Invoice (type, account_party_id, issue_date, grand_total) VALUES ('SALES', 1, '2026-01-01', 120)"
      )
      .run()
    upTo5
      .prepare(
        'INSERT INTO InvoiceItem (invoice_id, product_id, quantity, unit_price, vat_rate, vat_amount, line_total) VALUES (1, 1, 1, 100, 20, 20, 120)'
      )
      .run()
    runMigrations(upTo5, loadMigrations())
    expect(upTo5.prepare('SELECT discount_total, grand_total FROM Invoice').get()).toEqual({
      discount_total: 0,
      grand_total: 120
    })
    expect(upTo5.prepare('SELECT discount_amount, line_total FROM InvoiceItem').get()).toEqual({
      discount_amount: 0,
      line_total: 120
    })
    expect(() => {
      runMigrations(upTo5, loadMigrations())
    }).not.toThrow()
    upTo5.close()
  })

  it('iskonto sütunlarının varsayılanı 0 dır', () => {
    invoice()
    item()
    expect(db.prepare('SELECT discount_total FROM Invoice').get()).toEqual({ discount_total: 0 })
    expect(db.prepare('SELECT discount_amount FROM InvoiceItem').get()).toEqual({
      discount_amount: 0
    })
  })

  it('iskonto değerleri kaydedilir, negatif iskonto reddedilir', () => {
    invoice(250)
    item(75)
    expect(db.prepare('SELECT discount_total FROM Invoice').get()).toEqual({ discount_total: 250 })
    expect(db.prepare('SELECT discount_amount FROM InvoiceItem').get()).toEqual({
      discount_amount: 75
    })
    expect(() => {
      invoice(-1)
    }).toThrow(/CHECK/)
    expect(() => {
      item(-1)
    }).toThrow(/CHECK/)
  })
})
