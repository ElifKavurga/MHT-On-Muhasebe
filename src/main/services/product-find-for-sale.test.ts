import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { ProductService } from './product-service'

/** S7-A6.1: hızlı satışta barkod veya stok kodu ile tam eşleşme araması. */

let db: Database.Database
let session: SessionStore
let service: ProductService

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const insert = db.prepare(
    'INSERT INTO Product (code, name, barcode, sale_price, is_active) VALUES (?, ?, ?, ?, ?)'
  )
  insert.run('STK-0001', 'Kalem', '8690000000017', 1_000, 1)
  insert.run('STK-0002', 'Defter', null, 2_500, 1)
  insert.run('STK-0003', 'Eski', '8690000000031', 500, 0)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new ProductService(db, session)
})
afterEach(() => {
  db.close()
})

describe('product:find-for-sale', () => {
  it('barkodla bulur', () => {
    expect(service.findForSale({ code: '8690000000017' })).toMatchObject({ name: 'Kalem' })
  })

  it('stok koduyla bulur; küçük harf ve boşluk fark etmez', () => {
    expect(service.findForSale({ code: ' stk-0002 ' })).toMatchObject({ name: 'Defter' })
  })

  it('bulunamazsa null; kısmi eşleşme sayılmaz', () => {
    expect(service.findForSale({ code: '999' })).toBeNull()
    expect(service.findForSale({ code: '869000000' })).toBeNull()
  })

  it('pasif ürün satılamaz ve ne yapılacağını söyler', () => {
    expect(() => service.findForSale({ code: '8690000000031' })).toThrow(/pasif/)
  })

  it('boş kod Zod ile reddedilir; oturum şart', () => {
    expect(() => service.findForSale({ code: '   ' })).toThrow()
    session.end()
    expect(() => service.findForSale({ code: 'STK-0001' })).toThrow()
  })
})
