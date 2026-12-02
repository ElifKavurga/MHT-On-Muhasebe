import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

describe('migration 020 (fiyat listesi)', () => {
  const setup = (): Database.Database => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db, loadMigrations())
    db.prepare("INSERT INTO AccountParty (name, type) VALUES ('C', 'CUSTOMER')").run()
    db.prepare("INSERT INTO Product (name) VALUES ('P')").run()
    db.prepare("INSERT INTO PriceList (name) VALUES ('Toptan')").run()
    return db
  }

  it('liste adı büyük/küçük harf duyarsız benzersizdir; ürün başına tek fiyat; negatif fiyat reddedilir', () => {
    const db = setup()
    expect(() => db.prepare("INSERT INTO PriceList (name) VALUES ('TOPTAN')").run()).toThrow(
      /UNIQUE/
    )
    const item = db.prepare(
      'INSERT INTO PriceListItem (price_list_id, product_id, price) VALUES (1, 1, ?)'
    )
    item.run(100)
    expect(() => item.run(200)).toThrow(/UNIQUE/)
    expect(() =>
      db
        .prepare('INSERT INTO PriceListItem (price_list_id, product_id, price) VALUES (1, 2, -1)')
        .run()
    ).toThrow()
    db.close()
  })

  it('cari listeye bağlanır; olmayan listeye bağlanamaz', () => {
    const db = setup()
    db.prepare('UPDATE AccountParty SET price_list_id = 1 WHERE id = 1').run()
    expect(() =>
      db.prepare('UPDATE AccountParty SET price_list_id = 99 WHERE id = 1').run()
    ).toThrow(/FOREIGN KEY/)
    db.close()
  })
})
