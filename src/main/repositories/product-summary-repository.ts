import type Database from 'better-sqlite3'
import {
  type ProductSummaryRequest,
  type ProductSummaryRow,
  isCriticalStock
} from '@shared/schemas/product-summary'

/**
 * Ürün özet sorgusu; yalnızca okur. Stok, ürün kartındaki alandan değil stok hareketlerinden (iptal
 * ters hareketleri dahil) türetilir; satış/alış miktarı ve KDV hariç tutarı dönemde düzenlenip iptal
 * edilmemiş faturaların kalemlerinden gelir (kalem net = genel toplam − KDV; genel iskonto dağıtılmış).
 * Uçlar dahildir. Dönemde hareketi olmayan ve dönem başı stoku sıfır olan ürün listelenmez.
 */
export class ProductSummaryRepository {
  constructor(private readonly db: Database.Database) {}

  rows({ startDate, endDate, status }: ProductSummaryRequest): ProductSummaryRow[] {
    const statusFilter =
      status === 'active'
        ? 'AND p.is_active = 1'
        : status === 'passive'
          ? 'AND p.is_active = 0'
          : ''
    const rows = this.db
      .prepare(
        `WITH sm AS (
           SELECT product_id AS pid,
             SUM(CASE WHEN date < @start THEN CASE type WHEN 'IN' THEN quantity ELSE -quantity END
                      ELSE 0 END) AS openingStock,
             SUM(CASE WHEN date BETWEEN @start AND @end AND type = 'IN' THEN quantity ELSE 0 END) AS stockIn,
             SUM(CASE WHEN date BETWEEN @start AND @end AND type = 'OUT' THEN quantity ELSE 0 END) AS stockOut
           FROM StockMovement GROUP BY product_id
         ),
         it AS (
           SELECT ii.product_id AS pid,
             SUM(CASE WHEN i.type = 'SALES' THEN CASE WHEN i.is_return = 1 THEN -ii.quantity ELSE ii.quantity END ELSE 0 END) AS salesQty,
             SUM(CASE WHEN i.type = 'SALES' THEN CASE WHEN i.is_return = 1 THEN -(ii.line_total - ii.vat_amount) ELSE ii.line_total - ii.vat_amount END ELSE 0 END) AS salesNet,
             SUM(CASE WHEN i.type = 'PURCHASE' THEN CASE WHEN i.is_return = 1 THEN -ii.quantity ELSE ii.quantity END ELSE 0 END) AS purchaseQty,
             SUM(CASE WHEN i.type = 'PURCHASE' THEN CASE WHEN i.is_return = 1 THEN -(ii.line_total - ii.vat_amount) ELSE ii.line_total - ii.vat_amount END ELSE 0 END) AS purchaseNet
           FROM InvoiceItem ii JOIN Invoice i ON i.id = ii.invoice_id
           WHERE i.status = 'ISSUED' AND i.issue_date BETWEEN @start AND @end
           GROUP BY ii.product_id
         )
         SELECT p.id AS productId, p.code, p.name, p.unit, p.is_active AS active,
                p.critical_stock_level AS criticalLevel,
                COALESCE(sm.openingStock, 0) AS openingStock, COALESCE(sm.stockIn, 0) AS stockIn,
                COALESCE(sm.stockOut, 0) AS stockOut,
                COALESCE(it.salesQty, 0) AS salesQty, COALESCE(it.salesNet, 0) AS salesNet,
                COALESCE(it.purchaseQty, 0) AS purchaseQty, COALESCE(it.purchaseNet, 0) AS purchaseNet
           FROM Product p
           LEFT JOIN sm ON sm.pid = p.id
           LEFT JOIN it ON it.pid = p.id
          WHERE (COALESCE(sm.openingStock, 0) <> 0 OR COALESCE(sm.stockIn, 0) > 0
                 OR COALESCE(sm.stockOut, 0) > 0 OR COALESCE(it.salesQty, 0) > 0
                 OR COALESCE(it.purchaseQty, 0) > 0)
            ${statusFilter}
          ORDER BY p.name COLLATE NOCASE, p.id`
      )
      .all({ start: startDate, end: endDate }) as (Omit<
      ProductSummaryRow,
      'isActive' | 'closingStock' | 'isCritical'
    > & { active: 0 | 1 })[]
    return rows.map(({ active, ...r }) => {
      const closingStock = r.openingStock + r.stockIn - r.stockOut
      return {
        ...r,
        isActive: active === 1,
        closingStock,
        isCritical: isCriticalStock(closingStock, r.criticalLevel)
      }
    })
  }
}
