import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { ProductRepository, type ProductWrite } from './product-repository'

let db: Database.Database
let repo: ProductRepository

beforeEach(() => {
  db = new Database(':memory:')
  runMigrations(db, loadMigrations())
  repo = new ProductRepository(db)
})
afterEach(() => {
  db.close()
})

const make = (patch: Partial<ProductWrite> = {}): ProductWrite => ({
  code: 'STK-0001',
  name: 'Kalem',
  barcode: null,
  unit: 'ADET',
  vatRate: 20,
  purchasePrice: 0,
  salePrice: 0,
  criticalStockLevel: 0,
  ...patch
})
const all = { isActive: 'all', page: 1, pageSize: 50 } as const

describe('ProductRepository', () => {
  it('oluşturur; stok 0, kayıt aktif başlar', () => {
    const record = repo.create(make({ barcode: '8690000000017', salePrice: 1250, vatRate: 10 }))
    expect(record).toMatchObject({
      code: 'STK-0001',
      stockQuantity: 0,
      isActive: true,
      barcode: '8690000000017',
      salePrice: 1250,
      vatRate: 10
    })
    expect(record.createdAt).toBe(record.updatedAt)
  })

  it('findById, findByCode ve findByBarcode kaydı bulur, yoksa null döner', () => {
    const { id } = repo.create(make({ barcode: '8690000000017' }))
    expect(repo.findById(id)?.name).toBe('Kalem')
    expect(repo.findByCode('STK-0001')?.id).toBe(id)
    expect(repo.findByBarcode('8690000000017')?.id).toBe(id)
    expect(repo.findById(999)).toBeNull()
    expect(repo.findByCode('YOK')).toBeNull()
    expect(repo.findByBarcode('0000')).toBeNull()
  })

  it('günceller, stok miktarına dokunmaz', () => {
    const { id } = repo.create(make())
    db.prepare('UPDATE Product SET stock_quantity = 40 WHERE id = ?').run(id)
    const updated = repo.update(id, make({ name: 'Yeni Ad', unit: 'KG', salePrice: 500 }))
    expect(updated).toMatchObject({
      name: 'Yeni Ad',
      unit: 'KG',
      salePrice: 500,
      stockQuantity: 40
    })
    expect(repo.update(999, make())).toBeNull()
  })

  it('kod ve barkod benzersizliği veritabanında da korunur', () => {
    repo.create(make({ barcode: '1111' }))
    expect(() => repo.create(make({ name: 'B', barcode: null }))).toThrow(/UNIQUE/)
    expect(() => repo.create(make({ code: 'STK-0002', barcode: '1111' }))).toThrow(/UNIQUE/)
  })

  it('maxCodeNumber yalnızca STK-sayı kodlarına bakar', () => {
    expect(repo.maxCodeNumber()).toBe(0)
    repo.create(make({ code: 'STK-0007' }))
    repo.create(make({ code: 'STK-12', name: 'B' }))
    repo.create(make({ code: 'STK-X1', name: 'C' }))
    repo.create(make({ code: 'ELLE', name: 'D' }))
    expect(repo.maxCodeNumber()).toBe(12)
  })

  it('softDelete pasife alır, kaydı silmez', () => {
    const { id } = repo.create(make())
    expect(repo.softDelete(id)).toBe(true)
    expect(repo.findById(id)?.isActive).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS n FROM Product').get()).toEqual({ n: 1 })
    expect(repo.softDelete(999)).toBe(false)
  })

  describe('list', () => {
    beforeEach(() => {
      repo.create(make({ code: 'STK-0001', name: 'Çelik Kalem', barcode: '8690001' }))
      repo.create(make({ code: 'STK-0002', name: 'Anadolu Kağıt', unit: 'PAKET' }))
      repo.create(make({ code: 'STK-0003', name: 'Beta Boya', unit: 'KG', barcode: '8690003' }))
      const passive = repo.create(make({ code: 'STK-0004', name: 'Eski Ürün' }))
      repo.softDelete(passive.id)
    })

    it('ada göre sıralar; isActive true ise pasifleri gizler', () => {
      const result = repo.list({ isActive: true, page: 1, pageSize: 50 })
      expect(result.items.map((i) => i.name)).toEqual(['Anadolu Kağıt', 'Beta Boya', 'Çelik Kalem'])
      expect(result.total).toBe(3)
    })

    it('pasifleri yalnızca isteyince getirir', () => {
      expect(repo.list(all).total).toBe(4)
      expect(repo.list({ ...all, isActive: false }).items.map((i) => i.name)).toEqual(['Eski Ürün'])
    })

    it('birime göre süzer', () => {
      expect(repo.list({ ...all, unit: 'KG' }).items.map((i) => i.code)).toEqual(['STK-0003'])
    })

    it('ad, kod ve barkodda arar', () => {
      expect(repo.list({ ...all, search: 'beta' }).total).toBe(1)
      expect(repo.list({ ...all, search: 'STK-0002' }).total).toBe(1)
      expect(repo.list({ ...all, search: '8690' }).total).toBe(2)
      expect(repo.list({ ...all, search: 'yokyok' }).total).toBe(0)
    })

    it('LIKE özel karakterlerini düz metin sayar', () => {
      expect(repo.list({ ...all, search: '%' }).total).toBe(0)
      expect(repo.list({ ...all, search: '_' }).total).toBe(0)
    })

    it('sayfalar ve toplamı bütün kayıtlar üzerinden verir', () => {
      const page2 = repo.list({ isActive: 'all', page: 2, pageSize: 3 })
      expect(page2.total).toBe(4)
      expect(page2.items).toHaveLength(1)
    })
  })
})
