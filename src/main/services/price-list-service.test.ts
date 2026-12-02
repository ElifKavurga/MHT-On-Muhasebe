import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore } from '../auth/session-store'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import type { AppError } from '../errors/app-error'
import { PriceListService } from './price-list-service'

/** S7-A5.3: fiyat listeleri ve toplu fiyat güncelleme. */

let db: Database.Database
let session: SessionStore
let service: PriceListService
const P1 = 1
const P2 = 2
const P3 = 3

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  const party = db.prepare('INSERT INTO AccountParty (name, type) VALUES (?, ?)')
  party.run('Müşteri A', 'CUSTOMER')
  party.run('Müşteri B', 'CUSTOMER')
  const product = db.prepare('INSERT INTO Product (name, sale_price) VALUES (?, ?)')
  product.run('Kalem', 10_000)
  product.run('Defter', 25_000)
  product.run('Silgi', 333)
  session = new SessionStore()
  session.start(1, 'elif')
  service = new PriceListService(db, session)
})
afterEach(() => {
  db.close()
})

const save = (over: Partial<Parameters<PriceListService['save']>[0]> = {}) =>
  service.save({
    name: 'Toptan',
    isActive: true,
    items: [{ productId: P1, price: 9_000 }],
    partyIds: [1],
    ...over
  })
const cardPrice = (id: number): number =>
  (db.prepare('SELECT sale_price AS p FROM Product WHERE id = ?').get(id) as { p: number }).p

describe('liste kaydı', () => {
  it('liste, ürün fiyatları ve bağlı cariyle kaydedilir; karşılaştırma için kart fiyatı gelir', () => {
    const list = save()
    expect(list).toMatchObject({
      name: 'Toptan',
      isActive: true,
      items: [{ productId: P1, name: 'Kalem', price: 9_000, cardPrice: 10_000 }],
      parties: [{ id: 1, name: 'Müşteri A' }]
    })
    expect(service.list().items).toEqual([
      { id: list.id, name: 'Toptan', isActive: true, itemCount: 1, partyCount: 1 }
    ])
  })

  it('güncellemede ürün satırları tamamen değişir; çıkarılan cari listesiz kalır', () => {
    const { id } = save()
    save({ id, items: [{ productId: P2, price: 20_000 }], partyIds: [2] })
    const detail = service.get({ id })
    expect(detail.items.map((i) => i.productId)).toEqual([P2])
    expect(detail.parties.map((p) => p.id)).toEqual([2])
    expect(db.prepare('SELECT price_list_id AS l FROM AccountParty WHERE id = 1').get()).toEqual({
      l: null
    })
  })

  it('cari tek listeye bağlıdır: başka listeye eklenince eskisinden çıkar', () => {
    const a = save()
    const b = save({ name: 'Perakende', partyIds: [1] })
    expect(service.get({ id: a.id }).parties).toEqual([])
    expect(service.get({ id: b.id }).parties).toHaveLength(1)
  })

  it('aynı ad (büyük/küçük harf fark etmez) reddedilir; kendi adıyla güncelleme serbest', () => {
    const { id } = save()
    expect(() => save({ name: 'toptan' })).toThrow(/kullanılıyor/)
    expect(() => save({ id, name: 'TOPTAN' })).not.toThrow()
  })

  it('geçersiz giriş: negatif fiyat, kopya ürün, olmayan ürün/cari', () => {
    expect(() => save({ items: [{ productId: P1, price: -1 }] })).toThrow()
    expect(() =>
      save({
        items: [
          { productId: P1, price: 1 },
          { productId: P1, price: 2 }
        ]
      })
    ).toThrow()
    expect(() => save({ items: [{ productId: 99, price: 1 }] })).toThrow(/ürün/i)
    expect(() => save({ partyIds: [99] })).toThrow(/cari/i)
  })

  it('hata olursa hiçbir şey yazılmaz (tek transaction)', () => {
    expect(() => save({ partyIds: [99] })).toThrow()
    expect(service.list().items).toEqual([])
  })

  it('oturum olmadan çalışmaz', () => {
    session.end()
    expect(() => service.list()).toThrow()
  })
})

describe('cari fiyatları (faturada öneri)', () => {
  it('bağlı aktif listenin fiyatları; liste yok veya pasifse boş', () => {
    const { id } = save()
    expect(service.partyPrices({ accountPartyId: 1 })).toEqual({
      priceListId: id,
      name: 'Toptan',
      prices: [{ productId: P1, price: 9_000 }]
    })
    expect(service.partyPrices({ accountPartyId: 2 }).prices).toEqual([])
    save({ id, isActive: false })
    expect(service.partyPrices({ accountPartyId: 1 })).toEqual({
      priceListId: null,
      name: null,
      prices: []
    })
  })
})

describe('toplu fiyat güncelleme', () => {
  const bulk = (over: Record<string, unknown>) =>
    service.bulkUpdate({
      target: { kind: 'card' },
      productIds: [P1, P2, P3],
      mode: 'percent',
      value: 1_000,
      rounding: 'kurus',
      apply: false,
      ...over
    })

  it('önizleme hiçbir şey yazmaz', () => {
    const r = bulk({})
    expect(r.applied).toBe(false)
    expect(r.rows.map((x) => [x.name, x.oldPrice, x.newPrice])).toEqual([
      ['Defter', 25_000, 27_500],
      ['Kalem', 10_000, 11_000],
      ['Silgi', 333, 366]
    ])
    expect(cardPrice(P1)).toBe(10_000)
  })

  it('kart fiyatına uygulanır; önizleme ile aynı sonucu yazar', () => {
    const preview = bulk({})
    const done = bulk({ apply: true })
    expect(done.applied).toBe(true)
    expect(done.rows).toEqual(preview.rows)
    expect([cardPrice(P1), cardPrice(P2), cardPrice(P3)]).toEqual([11_000, 27_500, 366])
  })

  it('tutar ve lira yuvarlaması', () => {
    bulk({ mode: 'amount', value: 150, rounding: 'lira', productIds: [P3], apply: true })
    expect(cardPrice(P3)).toBe(500) // 333 + 150 = 483 → 500
  })

  it('listeye uygulanır: listede olmayan ürün kart fiyatından başlar ve listeye eklenir', () => {
    const { id } = save() // Kalem 9.000
    bulk({
      target: { kind: 'list', priceListId: id },
      productIds: [P1, P2],
      value: -1_000,
      apply: true
    })
    const items = service.get({ id }).items
    expect(items.find((i) => i.productId === P1)?.price).toBe(8_100) // 9.000 - %10
    expect(items.find((i) => i.productId === P2)?.price).toBe(22_500) // kart 25.000 - %10
    expect(cardPrice(P1)).toBe(10_000) // kart değişmez
  })

  it('sıfırın altına düşen ürün tüm işlemi geri alır', () => {
    expect(() => bulk({ mode: 'amount', value: -5_000, apply: true })).toThrow(/sıfırın altına/)
    expect(cardPrice(P1)).toBe(10_000)
    expect(cardPrice(P2)).toBe(25_000)
  })

  it('olmayan ürün veya liste reddedilir; boş seçim Zod ile', () => {
    expect(() => bulk({ productIds: [99] })).toThrow()
    expect(() => bulk({ target: { kind: 'list', priceListId: 99 } })).toThrow()
    let err: AppError | undefined
    try {
      bulk({ productIds: [] })
    } catch (e) {
      err = e as AppError
    }
    expect(err).toBeDefined()
  })

  it('denetim kaydı yalnızca hedef, yöntem ve sayıyı yazar', () => {
    bulk({ apply: true })
    const row = db
      .prepare("SELECT details FROM AuditLog WHERE action = 'PRICE_BULK_UPDATE'")
      .get() as { details: string }
    expect(row.details).toBe('kart fiyatı, yüzde, 3 ürün')
  })
})
