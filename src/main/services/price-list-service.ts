import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  bulkPriceRequestSchema,
  type BulkPriceRequest,
  partyPricesRequestSchema,
  priceListGetRequestSchema,
  priceListInputSchema,
  type PriceListInput
} from '@shared/schemas/price-list'
import type { SessionStore } from '../auth/session-store'
import { newPrice } from '../domain/price-update'
import { AppError } from '../errors/app-error'
import { AuditRecorder } from './audit-recorder'

const NOT_FOUND = 'Fiyat listesi bulunamadı. Listeyi yenileyip tekrar deneyin.'

interface ListRow {
  id: number
  name: string
  is_active: number
}

/**
 * Fiyat listeleri ve toplu fiyat güncelleme (S7-A5.3). Liste ürün başına özel satış fiyatı tutar
 * (KDV hariç kuruş); listede olmayan ürün kart fiyatını kullanır. Cari en fazla bir listeye bağlıdır.
 * Kayıt ve toplu güncelleme tek transaction'dadır. Fiyat listeleri finansal kayıt değildir; kayıtta
 * ürün satırları tamamen değiştirilir. Faturalar kaydedildiği fiyatla kalır.
 */
export class PriceListService {
  private readonly saveTx: (input: PriceListInput) => IpcResponse<'price-list:save'>
  private readonly bulkTx: (request: BulkPriceRequest) => IpcResponse<'price-list:bulk-update'>

  constructor(
    private readonly db: Database.Database,
    private readonly session: SessionStore,
    private readonly audit = new AuditRecorder(db)
  ) {
    this.saveTx = db.transaction((input: PriceListInput) => this.saveNow(input))
    this.bulkTx = db.transaction((request: BulkPriceRequest) => this.bulkNow(request))
  }

  list(): IpcResponse<'price-list:list'> {
    this.session.require()
    const rows = this.db
      .prepare(
        `SELECT l.id, l.name, l.is_active AS active,
                (SELECT COUNT(*) FROM PriceListItem i WHERE i.price_list_id = l.id) AS itemCount,
                (SELECT COUNT(*) FROM AccountParty p WHERE p.price_list_id = l.id) AS partyCount
           FROM PriceList l ORDER BY l.is_active DESC, l.name COLLATE NOCASE`
      )
      .all() as {
      id: number
      name: string
      active: number
      itemCount: number
      partyCount: number
    }[]
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        isActive: r.active === 1,
        itemCount: r.itemCount,
        partyCount: r.partyCount
      }))
    }
  }

  get(request: IpcRequest<'price-list:get'>): IpcResponse<'price-list:get'> {
    this.session.require()
    return this.detail(priceListGetRequestSchema.parse(request).id)
  }

  save(request: IpcRequest<'price-list:save'>): IpcResponse<'price-list:save'> {
    this.session.require()
    return this.saveTx(priceListInputSchema.parse(request))
  }

  /** Cari bağlı, aktif bir listeye sahipse fiyatlarını döner (faturada öneri için). */
  partyPrices(
    request: IpcRequest<'price-list:party-prices'>
  ): IpcResponse<'price-list:party-prices'> {
    this.session.require()
    const { accountPartyId } = partyPricesRequestSchema.parse(request)
    const list = this.db
      .prepare(
        `SELECT l.id, l.name FROM AccountParty p JOIN PriceList l ON l.id = p.price_list_id
          WHERE p.id = ? AND l.is_active = 1`
      )
      .get(accountPartyId) as { id: number; name: string } | undefined
    if (!list) return { priceListId: null, name: null, prices: [] }
    const prices = this.db
      .prepare('SELECT product_id AS productId, price FROM PriceListItem WHERE price_list_id = ?')
      .all(list.id) as { productId: number; price: number }[]
    return { priceListId: list.id, name: list.name, prices }
  }

  bulkUpdate(request: IpcRequest<'price-list:bulk-update'>): IpcResponse<'price-list:bulk-update'> {
    this.session.require()
    return this.bulkTx(bulkPriceRequestSchema.parse(request))
  }

  private detail(id: number): IpcResponse<'price-list:get'> {
    const list = this.db
      .prepare('SELECT id, name, is_active FROM PriceList WHERE id = ?')
      .get(id) as ListRow | undefined
    if (!list) throw AppError.notFound(NOT_FOUND)
    const items = this.db
      .prepare(
        `SELECT i.product_id AS productId, p.code, p.name, p.unit, i.price, p.sale_price AS cardPrice
           FROM PriceListItem i JOIN Product p ON p.id = i.product_id
          WHERE i.price_list_id = ? ORDER BY p.name COLLATE NOCASE, p.id`
      )
      .all(id) as IpcResponse<'price-list:get'>['items']
    const parties = this.db
      .prepare(
        'SELECT id, name FROM AccountParty WHERE price_list_id = ? ORDER BY name COLLATE NOCASE, id'
      )
      .all(id) as { id: number; name: string }[]
    return { id: list.id, name: list.name, isActive: list.is_active === 1, items, parties }
  }

  private saveNow(input: PriceListInput): IpcResponse<'price-list:save'> {
    const clash = this.db
      .prepare('SELECT id FROM PriceList WHERE name = ? AND id IS NOT ?')
      .get(input.name, input.id ?? null)
    if (clash) {
      throw AppError.alreadyExists('Bu liste adı kullanılıyor. Farklı bir ad girin.', {
        name: ['Liste adı kullanılıyor; farklı bir ad girin']
      })
    }
    const now = new Date().toISOString()
    let id: number
    if (input.id === undefined) {
      id = Number(
        this.db
          .prepare(
            'INSERT INTO PriceList (name, is_active, created_at, updated_at) VALUES (?, ?, ?, ?)'
          )
          .run(input.name, input.isActive ? 1 : 0, now, now).lastInsertRowid
      )
    } else {
      id = input.id
      const found = this.db.prepare('SELECT id FROM PriceList WHERE id = ?').get(id)
      if (!found) throw AppError.notFound(NOT_FOUND)
      this.db
        .prepare('UPDATE PriceList SET name = ?, is_active = ?, updated_at = ? WHERE id = ?')
        .run(input.name, input.isActive ? 1 : 0, now, id)
    }

    this.checkProducts(input.items.map((i) => i.productId))
    this.db.prepare('DELETE FROM PriceListItem WHERE price_list_id = ?').run(id)
    const insert = this.db.prepare(
      'INSERT INTO PriceListItem (price_list_id, product_id, price) VALUES (?, ?, ?)'
    )
    for (const item of input.items) insert.run(id, item.productId, item.price)

    this.checkParties(input.partyIds)
    // Bu listeden çıkarılan cariler listesiz kalır; eklenenler başka listeden alınır (cari tek listeli).
    this.db.prepare('UPDATE AccountParty SET price_list_id = NULL WHERE price_list_id = ?').run(id)
    const assign = this.db.prepare(
      'UPDATE AccountParty SET price_list_id = ?, updated_at = ? WHERE id = ?'
    )
    for (const partyId of input.partyIds) assign.run(id, now, partyId)

    this.audit.recordAction({
      action: AUDIT_ACTIONS.PRICE_LIST_SAVE,
      userId: this.session.current()?.userId,
      entityType: 'PriceList',
      entityId: id,
      details: `${String(input.items.length)} ürün, ${String(input.partyIds.length)} cari`
    })
    return this.detail(id)
  }

  private checkProducts(ids: number[]): void {
    if (ids.length === 0) return
    const marks = ids.map(() => '?').join(',')
    const found = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM Product WHERE id IN (${marks})`).get(...ids) as {
        n: number
      }
    ).n
    if (found !== ids.length) {
      throw AppError.businessRule(
        'Seçilen ürünlerden biri bulunamadı. Listeyi yenileyip tekrar deneyin.'
      )
    }
  }

  private checkParties(ids: number[]): void {
    if (ids.length === 0) return
    const marks = ids.map(() => '?').join(',')
    const found = (
      this.db
        .prepare(`SELECT COUNT(*) AS n FROM AccountParty WHERE id IN (${marks})`)
        .get(...ids) as {
        n: number
      }
    ).n
    if (found !== new Set(ids).size) {
      throw AppError.businessRule(
        'Seçilen carilerden biri bulunamadı. Listeyi yenileyip tekrar deneyin.'
      )
    }
  }

  private bulkNow(request: BulkPriceRequest): IpcResponse<'price-list:bulk-update'> {
    const ids = [...new Set(request.productIds)]
    this.checkProducts(ids)
    let listId: number | null = null
    if (request.target.kind === 'list') {
      listId = request.target.priceListId
      if (!this.db.prepare('SELECT id FROM PriceList WHERE id = ?').get(listId)) {
        throw AppError.notFound(NOT_FOUND)
      }
    }
    const marks = ids.map(() => '?').join(',')
    // Eski fiyat: liste hedefinde listedeki fiyat, yoksa kart fiyatı; kart hedefinde kart fiyatı.
    const products = this.db
      .prepare(
        `SELECT p.id, p.name, p.sale_price AS card, i.price AS listed
           FROM Product p LEFT JOIN PriceListItem i ON i.product_id = p.id AND i.price_list_id = ?
          WHERE p.id IN (${marks}) ORDER BY p.name COLLATE NOCASE, p.id`
      )
      .all(listId, ...ids) as { id: number; name: string; card: number; listed: number | null }[]

    const rows = products.map((p) => {
      const oldPrice = listId === null ? p.card : (p.listed ?? p.card)
      const next = newPrice(oldPrice, request.mode, request.value, request.rounding)
      if (next === null) {
        throw AppError.businessRule(
          `"${p.name}" için yeni fiyat sıfırın altına düşüyor. Değeri küçültün veya ürünü seçimden çıkarın.`
        )
      }
      return { productId: p.id, name: p.name, oldPrice, newPrice: next }
    })
    if (!request.apply) return { applied: false, rows }

    const now = new Date().toISOString()
    if (listId === null) {
      const update = this.db.prepare(
        'UPDATE Product SET sale_price = ?, updated_at = ? WHERE id = ?'
      )
      for (const r of rows) update.run(r.newPrice, now, r.productId)
    } else {
      const upsert = this.db.prepare(
        `INSERT INTO PriceListItem (price_list_id, product_id, price) VALUES (?, ?, ?)
           ON CONFLICT (price_list_id, product_id) DO UPDATE SET price = excluded.price`
      )
      for (const r of rows) upsert.run(listId, r.productId, r.newPrice)
    }
    // Denetim kaydı: ürün adı ve tutar yazılmaz; hedef, yöntem ve ürün sayısı yazılır.
    this.audit.recordAction({
      action: AUDIT_ACTIONS.PRICE_BULK_UPDATE,
      userId: this.session.current()?.userId,
      entityType: listId === null ? 'Product' : 'PriceList',
      entityId: listId,
      details: `${listId === null ? 'kart fiyatı' : 'liste'}, ${request.mode === 'percent' ? 'yüzde' : 'tutar'}, ${String(rows.length)} ürün`
    })
    return { applied: true, rows }
  }
}
