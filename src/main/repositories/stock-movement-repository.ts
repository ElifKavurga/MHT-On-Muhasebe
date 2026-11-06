import type Database from 'better-sqlite3'
import type { StockMovementItem } from '@shared/schemas/stock-movement'
import type { StockMovementType } from '@shared/types/invoice'

export interface StockMovementFilter {
  productId?: number | undefined
  type?: StockMovementType | undefined
  dateFrom?: string | undefined
  dateTo?: string | undefined
  page: number
  pageSize: number
}

interface Row {
  id: number
  product_id: number
  product_name: string
  invoice_id: number | null
  invoice_number: string | null
  type: StockMovementType
  quantity: number
  unit_price: number
  date: string
  description: string | null
  created_at: string
}

function toItem(row: Row): StockMovementItem {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    type: row.type,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    date: row.date,
    description: row.description,
    createdAt: row.created_at
  }
}

const FROM = `FROM StockMovement m
  JOIN Product p ON p.id = m.product_id
  LEFT JOIN Invoice i ON i.id = m.invoice_id`

/** `StockMovement` tablosuna salt okunur erişim. Hareketler yalnızca fatura servisi tarafından yazılır. */
export class StockMovementRepository {
  constructor(private readonly db: Database.Database) {}

  /** Tüm hareketler; en yeni tarih önce, aynı tarihte son yazılan önce. */
  listAll(filter: Omit<StockMovementFilter, 'productId'>): {
    items: StockMovementItem[]
    total: number
  } {
    return this.list(filter)
  }

  /** Bir ürünün giriş/çıkış geçmişi. */
  listByProduct(
    productId: number,
    filter: Omit<StockMovementFilter, 'productId'>
  ): { items: StockMovementItem[]; total: number } {
    return this.list({ ...filter, productId })
  }

  list(filter: StockMovementFilter): { items: StockMovementItem[]; total: number } {
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.productId !== undefined) {
      where.push('m.product_id = @productId')
      params.productId = filter.productId
    }
    if (filter.type) {
      where.push('m.type = @type')
      params.type = filter.type
    }
    if (filter.dateFrom) {
      where.push('m.date >= @dateFrom')
      params.dateFrom = filter.dateFrom
    }
    if (filter.dateTo) {
      where.push('m.date <= @dateTo')
      params.dateTo = filter.dateTo
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n ${FROM} ${clause}`).get(params) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `SELECT m.id, m.product_id, p.name AS product_name, m.invoice_id,
           i.invoice_number AS invoice_number, m.type, m.quantity, m.unit_price, m.date,
           m.description, m.created_at
         ${FROM} ${clause}
         ORDER BY m.date DESC, m.id DESC LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize
      }) as Row[]
    return { items: rows.map(toItem), total }
  }
}
