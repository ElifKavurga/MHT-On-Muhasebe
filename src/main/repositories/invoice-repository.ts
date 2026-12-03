import type Database from 'better-sqlite3'
import { nextAverageCost } from '../domain/average-cost'
import { allocateFifo, applyReturnCredits } from '@shared/utils/invoice-remaining'
import type { InvoiceDetail, InvoiceListItem } from '@shared/schemas/invoice'
import type { InvoiceStatus, InvoiceType, StockMovementType } from '@shared/types/invoice'
import { unlinkedPaid } from './unlinked-paid'

export interface InvoiceItemWrite {
  productId: number
  quantity: number
  unitPrice: number
  vatRate: number
  discountAmount: number
  vatAmount: number
  lineTotal: number
  /** İade kaleminde kaynak fatura kalemi. */
  sourceItemId?: number | null
}

/** Hesaplanmış fatura; toplamlar servis katmanında kalemlerden türetilmiş olmalıdır. */
export interface InvoiceWrite {
  invoiceNumber: string | null
  type: InvoiceType
  accountPartyId: number
  issueDate: string
  dueDate: string | null
  subtotal: number
  vatTotal: number
  discountTotal: number
  grandTotal: number
  status: InvoiceStatus
  description: string | null
  items: InvoiceItemWrite[]
  /** İade faturası: kaynak fatura (tür kaynağın türüdür). */
  isReturn?: boolean
  sourceInvoiceId?: number | null
}

export interface StockMovementWrite {
  productId: number
  invoiceId: number
  type: StockMovementType
  quantity: number
  unitPrice: number
  /** Hareketin maliyet anlık değeri (KDV hariç kuruş); bilinmiyorsa null. */
  unitCost?: number | null
  date: string
  description: string | null
}

export interface InvoiceListFilter {
  search?: string | undefined
  type?: InvoiceType | undefined
  status?: InvoiceStatus | undefined
  accountPartyId?: number | undefined
  dateFrom?: string | undefined
  dateTo?: string | undefined
  page: number
  pageSize: number
}

export interface PartyRow {
  id: number
  name: string
  type: 'CUSTOMER' | 'SUPPLIER' | 'BOTH'
  isActive: boolean
}

export interface ProductRow {
  id: number
  name: string
  unit: string
  stockQuantity: number
  isActive: boolean
}

/** Cari bakiye sütunu: satışta borç, alışta alacak. */
export type BalanceColumn = 'borc_bakiye' | 'alacak_bakiye'

interface InvoiceRow {
  id: number
  invoice_number: string | null
  type: InvoiceType
  account_party_id: number
  account_party_name: string
  issue_date: string
  due_date: string | null
  subtotal: number
  vat_total: number
  discount_total: number
  grand_total: number
  status: InvoiceStatus
  description: string | null
  is_return: number
  source_invoice_id: number | null
  source_invoice_number: string | null
  returned_amount: number
  is_active: number
  created_at: string
  updated_at: string
}

interface ItemRow {
  id: number
  invoice_id: number
  product_id: number
  product_name: string
  quantity: number
  unit_price: number
  vat_rate: number
  vat_amount: number
  discount_amount: number
  line_total: number
  source_item_id: number | null
  returned_quantity: number
}

const SELECT_INVOICE = `SELECT i.id, i.invoice_number, i.type, i.account_party_id,
    a.name AS account_party_name, i.issue_date, i.due_date, i.subtotal, i.vat_total,
    i.discount_total, i.grand_total, i.status, i.description, i.is_return, i.source_invoice_id,
    src.invoice_number AS source_invoice_number,
    COALESCE((SELECT SUM(r.grand_total) FROM Invoice r
               WHERE r.source_invoice_id = i.id AND r.is_return = 1 AND r.status = 'ISSUED'), 0) AS returned_amount,
    i.is_active, i.created_at, i.updated_at
  FROM Invoice i JOIN AccountParty a ON a.id = i.account_party_id
  LEFT JOIN Invoice src ON src.id = i.source_invoice_id`

function toRecord(row: InvoiceRow): InvoiceListItem {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    type: row.type,
    accountPartyId: row.account_party_id,
    accountPartyName: row.account_party_name,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    subtotal: row.subtotal,
    vatTotal: row.vat_total,
    discountTotal: row.discount_total,
    grandTotal: row.grand_total,
    remainingAmount: null,
    status: row.status,
    description: row.description,
    isReturn: row.is_return === 1,
    sourceInvoiceId: row.source_invoice_id,
    sourceInvoiceNumber: row.source_invoice_number,
    returnedAmount: row.returned_amount,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * `Invoice`, `InvoiceItem` ve `StockMovement` tablolarına SQL erişimi. Çok tablolu yazmalar
 * için tek transaction'ı çağıran servis açar; burada transaction yönetilmez. Fiziksel silme yoktur.
 */
export class InvoiceRepository {
  constructor(private readonly db: Database.Database) {}

  /** Fatura başlığını, kalemlerini ve (varsa) stok hareketlerini yazar. Transaction içinde çağrılmalıdır. */
  createWithDetails(
    data: InvoiceWrite,
    movements: Omit<StockMovementWrite, 'invoiceId'>[]
  ): number {
    const now = new Date().toISOString()
    const result = this.db
      .prepare(
        `INSERT INTO Invoice
          (invoice_number, type, account_party_id, issue_date, due_date, subtotal, vat_total,
           discount_total, grand_total, status, description, is_return, source_invoice_id,
           created_at, updated_at)
         VALUES (@invoiceNumber, @type, @accountPartyId, @issueDate, @dueDate, @subtotal,
           @vatTotal, @discountTotal, @grandTotal, @status, @description, @isReturn,
           @sourceInvoiceId, @now, @now)`
      )
      .run({
        invoiceNumber: data.invoiceNumber,
        type: data.type,
        accountPartyId: data.accountPartyId,
        issueDate: data.issueDate,
        dueDate: data.dueDate,
        subtotal: data.subtotal,
        vatTotal: data.vatTotal,
        discountTotal: data.discountTotal,
        grandTotal: data.grandTotal,
        status: data.status,
        description: data.description,
        isReturn: data.isReturn === true ? 1 : 0,
        sourceInvoiceId: data.sourceInvoiceId ?? null,
        now
      })
    const id = Number(result.lastInsertRowid)
    const insertItem = this.db.prepare(
      `INSERT INTO InvoiceItem
        (invoice_id, product_id, quantity, unit_price, vat_rate, discount_amount, vat_amount, line_total,
         source_item_id)
       VALUES (@invoiceId, @productId, @quantity, @unitPrice, @vatRate, @discountAmount, @vatAmount, @lineTotal,
         @sourceItemId)`
    )
    for (const item of data.items) {
      insertItem.run({ ...item, sourceItemId: item.sourceItemId ?? null, invoiceId: id })
    }
    for (const movement of movements) this.addStockMovement({ ...movement, invoiceId: id })
    return id
  }

  /**
   * Taslak faturanın başlığını ve kalemlerini yeniden yazar (kalemler değiştirilir). Yalnızca taslak
   * için çağrılır; stok ve cari bakiyeye dokunmaz. Transaction içinde çağrılmalıdır.
   */
  replaceDraft(id: number, data: InvoiceWrite): void {
    this.db
      .prepare(
        `UPDATE Invoice SET invoice_number = @invoiceNumber, type = @type,
           account_party_id = @accountPartyId, issue_date = @issueDate, due_date = @dueDate,
           subtotal = @subtotal, vat_total = @vatTotal, discount_total = @discountTotal,
           grand_total = @grandTotal, description = @description, updated_at = @now
         WHERE id = @id AND status = 'DRAFT'`
      )
      .run({
        id,
        invoiceNumber: data.invoiceNumber,
        type: data.type,
        accountPartyId: data.accountPartyId,
        issueDate: data.issueDate,
        dueDate: data.dueDate,
        subtotal: data.subtotal,
        vatTotal: data.vatTotal,
        discountTotal: data.discountTotal,
        grandTotal: data.grandTotal,
        description: data.description,
        now: new Date().toISOString()
      })
    this.db.prepare('DELETE FROM InvoiceItem WHERE invoice_id = ?').run(id)
    const insertItem = this.db.prepare(
      `INSERT INTO InvoiceItem
        (invoice_id, product_id, quantity, unit_price, vat_rate, discount_amount, vat_amount, line_total)
       VALUES (@invoiceId, @productId, @quantity, @unitPrice, @vatRate, @discountAmount, @vatAmount, @lineTotal)`
    )
    for (const item of data.items) insertItem.run({ ...item, invoiceId: id })
  }

  /** Taslağı onaylı yapar ve numarasını yazar. Transaction içinde çağrılmalıdır. */
  issueDraft(id: number, invoiceNumber: string): void {
    this.db
      .prepare(
        `UPDATE Invoice SET status = 'ISSUED', invoice_number = @invoiceNumber, updated_at = @now
         WHERE id = @id AND status = 'DRAFT'`
      )
      .run({ id, invoiceNumber, now: new Date().toISOString() })
  }

  addStockMovement(m: StockMovementWrite): void {
    this.db
      .prepare(
        `INSERT INTO StockMovement
          (product_id, invoice_id, type, quantity, unit_price, unit_cost, date, description, created_at)
         VALUES (@productId, @invoiceId, @type, @quantity, @unitPrice, @unitCost, @date, @description, @now)`
      )
      .run({ ...m, unitCost: m.unitCost ?? null, now: new Date().toISOString() })
  }

  /** Ürünün güncel ağırlıklı ortalama maliyeti (KDV hariç kuruş). */
  averageCost(productId: number): number {
    const row = this.db.prepare('SELECT average_cost FROM Product WHERE id = ?').get(productId) as
      { average_cost: number } | undefined
    return row?.average_cost ?? 0
  }

  /**
   * Faturanın bir ürün için yazdığı hareketin kayıtlı maliyeti (iade ve iptalde stok, çıktığı maliyetle
   * geri girsin diye). Kayıt yoksa null.
   */
  movementCost(invoiceId: number, productId: number, type: 'IN' | 'OUT'): number | null {
    const row = this.db
      .prepare(
        `SELECT unit_cost FROM StockMovement
          WHERE invoice_id = ? AND product_id = ? AND type = ? AND unit_cost IS NOT NULL
          ORDER BY id LIMIT 1`
      )
      .get(invoiceId, productId, type) as { unit_cost: number } | undefined
    return row?.unit_cost ?? null
  }

  /**
   * Stok girişi: miktarı artırır ve ortalama maliyeti günceller (eski stok sıfır/eksiyse giriş maliyeti
   * ortalama olur). Transaction içinde çağrılmalıdır.
   */
  stockIn(productId: number, quantity: number, unitCost: number): void {
    const row = this.db
      .prepare('SELECT stock_quantity, average_cost FROM Product WHERE id = ?')
      .get(productId) as { stock_quantity: number; average_cost: number } | undefined
    if (!row) return
    const cost = nextAverageCost(row.stock_quantity, row.average_cost, quantity, unitCost)
    this.db
      .prepare(
        'UPDATE Product SET stock_quantity = stock_quantity + ?, average_cost = ?, updated_at = ? WHERE id = ?'
      )
      .run(quantity, cost, new Date().toISOString(), productId)
  }

  /** Ürün stok miktarını `delta` kadar değiştirir (negatif düşürür). */
  adjustStock(productId: number, delta: number): void {
    this.db
      .prepare(
        'UPDATE Product SET stock_quantity = stock_quantity + ?, updated_at = ? WHERE id = ?'
      )
      .run(delta, new Date().toISOString(), productId)
  }

  /** Cari bakiyesini `delta` kadar değiştirir (negatif düşürür). */
  adjustPartyBalance(partyId: number, column: BalanceColumn, delta: number): void {
    this.db
      .prepare(`UPDATE AccountParty SET ${column} = ${column} + ?, updated_at = ? WHERE id = ?`)
      .run(delta, new Date().toISOString(), partyId)
  }

  /** Durum değiştirir (iptal / taslak); kayıt yoksa `false`. */
  updateStatus(id: number, status: InvoiceStatus): boolean {
    return (
      this.db
        .prepare('UPDATE Invoice SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, new Date().toISOString(), id).changes > 0
    )
  }

  /**
   * Carilerin faturaya bağlı olmayan toplam tahsilatı (satış tarafı) ve ödemesi (alış tarafı).
   * Faturaya doğrudan bağlı ödemeler (`Payment`) buraya girmez; kalan tutar hesabında ayrıca düşülür.
   */
  paidTotals(partyIds: number[]): { partyId: number; type: InvoiceType; paid: number }[] {
    if (partyIds.length === 0) return []
    const marks = partyIds.map(() => '?').join(',')
    return unlinkedPaid(this.db, `AND m.account_party_id IN (${marks})`, partyIds)
  }

  /**
   * Onaylı faturaların kalan tutarı. Önce faturaya doğrudan bağlı ödemeler (`Payment`) düşülür;
   * faturaya bağlı olmayan cari tahsilat/ödeme toplamı kalanlara en eskiden başlayarak dağıtılır.
   */
  remainingByInvoice(partyIds: number[]): Map<number, number> {
    const paid = new Map(
      this.paidTotals(partyIds).map((p) => [`${String(p.partyId)}:${p.type}`, p.paid])
    )
    const invoicesInOrder = this.issuedForParties(partyIds)
    // İadeler önce kaynak faturadan düşer; aşan kısım bağlı olmayan tahsilat gibi dağıtılır.
    const credited = applyReturnCredits(
      invoicesInOrder,
      this.directPaidByInvoice(partyIds),
      this.returnsBySource(partyIds)
    )
    const direct = credited.direct
    for (const [key, extra] of credited.extra) paid.set(key, (paid.get(key) ?? 0) + extra)
    const groups = new Map<string, { id: number; grandTotal: number }[]>()
    for (const inv of invoicesInOrder) {
      const key = `${String(inv.partyId)}:${inv.type}`
      const open = Math.max(inv.grandTotal - (direct.get(inv.id) ?? 0), 0)
      // Diziye eklenir (her faturada kopyalamak çok faturalı caride karesel süre alıyordu).
      const group = groups.get(key)
      if (group) group.push({ id: inv.id, grandTotal: open })
      else groups.set(key, [{ id: inv.id, grandTotal: open }])
    }
    const remaining = new Map<number, number>()
    for (const [key, invoices] of groups) {
      for (const [id, left] of allocateFifo(invoices, paid.get(key) ?? 0)) remaining.set(id, left)
    }
    return remaining
  }

  /** Faturaya doğrudan bağlı ödeme toplamları (onaylı faturalar). */
  directPaidByInvoice(partyIds: number[]): Map<number, number> {
    if (partyIds.length === 0) return new Map()
    const marks = partyIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT p.invoice_id AS id, SUM(p.amount) AS paid
         FROM Payment p JOIN Invoice i ON i.id = p.invoice_id
         WHERE i.account_party_id IN (${marks})
         GROUP BY p.invoice_id`
      )
      .all(...partyIds) as { id: number; paid: number }[]
    return new Map(rows.map((r) => [r.id, r.paid]))
  }

  /** Faturaya bağlı onaylı iade var mı (varsa kaynak fatura iptal edilemez). */
  hasActiveReturns(invoiceId: number): boolean {
    return (
      this.db
        .prepare(
          "SELECT 1 FROM Invoice WHERE source_invoice_id = ? AND is_return = 1 AND status = 'ISSUED'"
        )
        .get(invoiceId) !== undefined
    )
  }

  /** Carilerin onaylı iade faturalarının kaynak fatura başına toplamı. */
  returnsBySource(partyIds: number[]): Map<number, number> {
    if (partyIds.length === 0) return new Map()
    const marks = partyIds.map(() => '?').join(',')
    const rows = this.db
      .prepare(
        `SELECT source_invoice_id AS id, SUM(grand_total) AS total FROM Invoice
         WHERE is_return = 1 AND status = 'ISSUED' AND account_party_id IN (${marks})
         GROUP BY source_invoice_id`
      )
      .all(...partyIds) as { id: number; total: number }[]
    return new Map(rows.map((r) => [r.id, r.total]))
  }

  /** Carilerin onaylı faturaları (iade hariç), en eski önce. */
  issuedForParties(
    partyIds: number[]
  ): { id: number; partyId: number; type: InvoiceType; grandTotal: number }[] {
    if (partyIds.length === 0) return []
    const marks = partyIds.map(() => '?').join(',')
    return this.db
      .prepare(
        `SELECT id, account_party_id AS partyId, type, grand_total AS grandTotal
         FROM Invoice WHERE status = 'ISSUED' AND is_return = 0 AND account_party_id IN (${marks})
         ORDER BY issue_date, id`
      )
      .all(...partyIds) as {
      id: number
      partyId: number
      type: InvoiceType
      grandTotal: number
    }[]
  }

  findParty(id: number): PartyRow | null {
    const row = this.db
      .prepare('SELECT id, name, type, is_active FROM AccountParty WHERE id = ?')
      .get(id) as
      { id: number; name: string; type: PartyRow['type']; is_active: number } | undefined
    return row
      ? { id: row.id, name: row.name, type: row.type, isActive: row.is_active === 1 }
      : null
  }

  findProducts(ids: number[]): Map<number, ProductRow> {
    const result = new Map<number, ProductRow>()
    const stmt = this.db.prepare(
      'SELECT id, name, unit, stock_quantity, is_active FROM Product WHERE id = ?'
    )
    for (const id of new Set(ids)) {
      const row = stmt.get(id) as
        | { id: number; name: string; unit: string; stock_quantity: number; is_active: number }
        | undefined
      if (row) {
        result.set(id, {
          id: row.id,
          name: row.name,
          unit: row.unit,
          stockQuantity: row.stock_quantity,
          isActive: row.is_active === 1
        })
      }
    }
    return result
  }

  findIdByNumber(invoiceNumber: string): number | null {
    const row = this.db
      .prepare('SELECT id FROM Invoice WHERE invoice_number = ?')
      .get(invoiceNumber) as { id: number } | undefined
    return row?.id ?? null
  }

  /** `prefix` ile başlayan (`SAT-2026-`) numaralardaki en büyük sıra numarası; yoksa 0. */
  maxSequence(prefix: string): number {
    const row = this.db
      .prepare(
        `SELECT MAX(CAST(SUBSTR(invoice_number, @start) AS INTEGER)) AS n FROM Invoice
         WHERE SUBSTR(invoice_number, 1, @len) = @prefix
           AND SUBSTR(invoice_number, @start) NOT GLOB '*[^0-9]*'
           AND LENGTH(invoice_number) > @len`
      )
      .get({ prefix, len: prefix.length, start: prefix.length + 1 }) as { n: number | null }
    return row.n ?? 0
  }

  findByIdWithItems(id: number): InvoiceDetail | null {
    const row = this.db.prepare(`${SELECT_INVOICE} WHERE i.id = ?`).get(id) as
      InvoiceRow | undefined
    if (!row) return null
    const items = this.db
      .prepare(
        `SELECT it.id, it.invoice_id, it.product_id, p.name AS product_name, it.quantity,
           it.unit_price, it.vat_rate, it.discount_amount, it.vat_amount, it.line_total,
           it.source_item_id,
           COALESCE((SELECT SUM(r.quantity) FROM InvoiceItem r JOIN Invoice ri ON ri.id = r.invoice_id
                      WHERE r.source_item_id = it.id AND ri.status = 'ISSUED'), 0) AS returned_quantity
         FROM InvoiceItem it JOIN Product p ON p.id = it.product_id
         WHERE it.invoice_id = ? ORDER BY it.id`
      )
      .all(id) as ItemRow[]
    return {
      ...toRecord(row),
      items: items.map((r) => ({
        id: r.id,
        invoiceId: r.invoice_id,
        productId: r.product_id,
        productName: r.product_name,
        quantity: r.quantity,
        unitPrice: r.unit_price,
        vatRate: r.vat_rate,
        vatAmount: r.vat_amount,
        discountAmount: r.discount_amount,
        lineTotal: r.line_total,
        sourceItemId: r.source_item_id,
        returnedQuantity: r.returned_quantity
      }))
    }
  }

  list(filter: InvoiceListFilter): { items: InvoiceListItem[]; total: number } {
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.type) {
      where.push('i.type = @type')
      params.type = filter.type
    }
    if (filter.status) {
      where.push('i.status = @status')
      params.status = filter.status
    }
    if (filter.accountPartyId !== undefined) {
      where.push('i.account_party_id = @accountPartyId')
      params.accountPartyId = filter.accountPartyId
    }
    if (filter.dateFrom) {
      where.push('i.issue_date >= @dateFrom')
      params.dateFrom = filter.dateFrom
    }
    if (filter.dateTo) {
      where.push('i.issue_date <= @dateTo')
      params.dateTo = filter.dateTo
    }
    const search = filter.search?.trim()
    if (search) {
      where.push(`(i.invoice_number LIKE @like ESCAPE '\\' OR a.name LIKE @like ESCAPE '\\')`)
      params.like = likePattern(search)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM Invoice i JOIN AccountParty a ON a.id = i.account_party_id ${clause}`
        )
        .get(params) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `${SELECT_INVOICE} ${clause} ORDER BY i.issue_date DESC, i.id DESC LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize
      }) as InvoiceRow[]
    return { items: rows.map(toRecord), total }
  }
}
