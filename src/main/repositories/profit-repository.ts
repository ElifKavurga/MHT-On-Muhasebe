import type Database from 'better-sqlite3'

export interface ProfitParts {
  /** Maliyeti bilinen satışların KDV hariç net tutarı (iadeler düşülmüş). */
  knownNet: number
  /** Bu satışların satılan mal maliyeti (iade maliyeti düşülmüş). */
  cost: number
  /** Maliyeti kayıtlı olmayan (migration 019 öncesi) satışların net tutarı. */
  unknownNet: number
}

/**
 * Satış kârı (FR-18, S7-A5.2); yalnızca okur. Gelir tarafıyla aynı küme: dönemde düzenlenmiş ve iptal
 * edilmemiş satış ve satış iadesi faturaları (fatura tarihi). Maliyet, faturanın kendi stok
 * hareketlerindeki `unit_cost` (çıkışta o anki ağırlıklı ortalama; iadede satışın çıktığı maliyet)
 * ile hesaplanır. Bir faturadaki ürünün maliyeti kayıtlı değilse o satır "maliyeti bilinmeyen" sayılır
 * ve kâr hesabına girmez; böylece eksik maliyet kârı şişirmez.
 */
export class ProfitRepository {
  constructor(private readonly db: Database.Database) {}

  byProduct(startDate: string, endDate: string): Map<number, ProfitParts> {
    const rows = this.db
      .prepare(
        `WITH mv AS (
           SELECT m.invoice_id AS iid, m.product_id AS pid,
                  SUM(m.quantity * COALESCE(m.unit_cost, 0)) AS cost,
                  SUM(m.unit_cost IS NULL) AS nulls
             FROM StockMovement m JOIN Invoice i ON i.id = m.invoice_id
            WHERE i.type = 'SALES' AND i.status = 'ISSUED' AND i.issue_date BETWEEN @start AND @end
              AND m.type = CASE WHEN i.is_return = 1 THEN 'IN' ELSE 'OUT' END
            GROUP BY m.invoice_id, m.product_id
         ),
         it AS (
           SELECT ii.invoice_id AS iid, ii.product_id AS pid, i.is_return AS ret,
                  SUM(ii.line_total - ii.vat_amount) AS net
             FROM InvoiceItem ii JOIN Invoice i ON i.id = ii.invoice_id
            WHERE i.type = 'SALES' AND i.status = 'ISSUED' AND i.issue_date BETWEEN @start AND @end
            GROUP BY ii.invoice_id, ii.product_id
         )
         SELECT it.pid AS pid,
                COALESCE(SUM(CASE WHEN COALESCE(mv.nulls, 1) = 0
                                  THEN CASE WHEN it.ret = 1 THEN -it.net ELSE it.net END END), 0) AS knownNet,
                COALESCE(SUM(CASE WHEN COALESCE(mv.nulls, 1) = 0
                                  THEN CASE WHEN it.ret = 1 THEN -mv.cost ELSE mv.cost END END), 0) AS cost,
                COALESCE(SUM(CASE WHEN COALESCE(mv.nulls, 1) <> 0
                                  THEN CASE WHEN it.ret = 1 THEN -it.net ELSE it.net END END), 0) AS unknownNet
           FROM it LEFT JOIN mv ON mv.iid = it.iid AND mv.pid = it.pid
          GROUP BY it.pid`
      )
      .all({ start: startDate, end: endDate }) as (ProfitParts & { pid: number })[]
    return new Map(rows.map(({ pid, ...parts }) => [pid, parts]))
  }

  total(startDate: string, endDate: string): ProfitParts {
    const sum: ProfitParts = { knownNet: 0, cost: 0, unknownNet: 0 }
    for (const p of this.byProduct(startDate, endDate).values()) {
      sum.knownNet += p.knownNet
      sum.cost += p.cost
      sum.unknownNet += p.unknownNet
    }
    return sum
  }
}
