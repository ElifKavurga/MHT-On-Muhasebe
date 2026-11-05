import type Database from 'better-sqlite3'
import type { ProductRecord, VatRate } from '@shared/types/product'

/** Repository'ye giren yazma verisi: boş metinler servis katmanında null'a çevrilmiş olmalıdır. */
export interface ProductWrite {
  code: string
  name: string
  barcode: string | null
  unit: string
  vatRate: VatRate
  purchasePrice: number
  salePrice: number
  criticalStockLevel: number
}

export interface ProductListFilter {
  search?: string | undefined
  unit?: string | undefined
  /** `'all'` pasifleri de getirir. */
  isActive: boolean | 'all'
  page: number
  pageSize: number
}

interface Row {
  id: number
  code: string | null
  name: string
  barcode: string | null
  unit: string
  vat_rate: VatRate
  purchase_price: number
  sale_price: number
  stock_quantity: number
  critical_stock_level: number
  is_active: number
  created_at: string
  updated_at: string
}

const COLUMNS = `id, code, name, barcode, unit, vat_rate, purchase_price, sale_price,
  stock_quantity, critical_stock_level, is_active, created_at, updated_at`

function toRecord(row: Row): ProductRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    barcode: row.barcode,
    unit: row.unit,
    vatRate: row.vat_rate,
    purchasePrice: row.purchase_price,
    salePrice: row.sale_price,
    stockQuantity: row.stock_quantity,
    criticalStockLevel: row.critical_stock_level,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

/** LIKE özel karakterlerini kaçırır (kullanıcı % veya _ yazabilir). */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * `Product` tablosuna yalnızca SQL erişimi. `stock_quantity` burada yazılmaz; stok yalnızca
 * hareketlerden türetilir. Fiziksel silme yoktur.
 */
export class ProductRepository {
  private readonly insertStmt: Database.Statement
  private readonly updateStmt: Database.Statement
  private readonly findByIdStmt: Database.Statement<[number], Row>
  private readonly findByCodeStmt: Database.Statement<[string], Row>
  private readonly findByBarcodeStmt: Database.Statement<[string], Row>
  private readonly maxCodeStmt: Database.Statement<[], { n: number | null }>
  private readonly archiveStmt: Database.Statement<[string, number]>

  constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare(
      `INSERT INTO Product
        (code, name, barcode, unit, vat_rate, purchase_price, sale_price,
         critical_stock_level, created_at, updated_at)
       VALUES (@code, @name, @barcode, @unit, @vatRate, @purchasePrice, @salePrice,
         @criticalStockLevel, @now, @now)`
    )
    this.updateStmt = db.prepare(
      `UPDATE Product SET code = @code, name = @name, barcode = @barcode, unit = @unit,
         vat_rate = @vatRate, purchase_price = @purchasePrice, sale_price = @salePrice,
         critical_stock_level = @criticalStockLevel, updated_at = @now
       WHERE id = @id`
    )
    this.findByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM Product WHERE id = ?`)
    this.findByCodeStmt = db.prepare(`SELECT ${COLUMNS} FROM Product WHERE code = ?`)
    this.findByBarcodeStmt = db.prepare(`SELECT ${COLUMNS} FROM Product WHERE barcode = ?`)
    this.maxCodeStmt = db.prepare(
      `SELECT MAX(CAST(SUBSTR(code, 5) AS INTEGER)) AS n FROM Product
       WHERE code GLOB 'STK-[0-9]*' AND code NOT GLOB 'STK-*[^0-9]*'`
    )
    this.archiveStmt = db.prepare('UPDATE Product SET is_active = 0, updated_at = ? WHERE id = ?')
  }

  /** Mevcut en büyük `STK-NNNN` numarası; yoksa 0. */
  maxCodeNumber(): number {
    return this.maxCodeStmt.get()?.n ?? 0
  }

  create(data: ProductWrite): ProductRecord {
    const result = this.insertStmt.run({ ...data, now: new Date().toISOString() })
    return this.mustFind(Number(result.lastInsertRowid))
  }

  update(id: number, data: ProductWrite): ProductRecord | null {
    const result = this.updateStmt.run({ ...data, id, now: new Date().toISOString() })
    return result.changes === 0 ? null : this.mustFind(id)
  }

  findById(id: number): ProductRecord | null {
    const row = this.findByIdStmt.get(id)
    return row ? toRecord(row) : null
  }

  findByCode(code: string): ProductRecord | null {
    const row = this.findByCodeStmt.get(code)
    return row ? toRecord(row) : null
  }

  findByBarcode(barcode: string): ProductRecord | null {
    const row = this.findByBarcodeStmt.get(barcode)
    return row ? toRecord(row) : null
  }

  list(filter: ProductListFilter): { items: ProductRecord[]; total: number } {
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.isActive !== 'all') {
      where.push('is_active = @isActive')
      params.isActive = filter.isActive ? 1 : 0
    }
    if (filter.unit) {
      where.push('unit = @unit')
      params.unit = filter.unit
    }
    const search = filter.search?.trim()
    if (search) {
      where.push(
        `(name LIKE @like ESCAPE '\\' OR code LIKE @like ESCAPE '\\' OR barcode LIKE @like ESCAPE '\\')`
      )
      params.like = likePattern(search)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM Product ${clause}`).get(params) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM Product ${clause}
         ORDER BY name COLLATE NOCASE, id LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize
      }) as Row[]
    return { items: rows.map(toRecord), total }
  }

  /** Pasife alır (`is_active = 0`); kayıt silinmez. Kayıt yoksa `false`. */
  softDelete(id: number): boolean {
    return this.archiveStmt.run(new Date().toISOString(), id).changes > 0
  }

  private mustFind(id: number): ProductRecord {
    const record = this.findById(id)
    if (!record) throw new Error('Ürün kaydı okunamadı')
    return record
  }
}
