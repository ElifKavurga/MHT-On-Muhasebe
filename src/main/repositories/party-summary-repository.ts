import type Database from 'better-sqlite3'
import type { PartySummaryRequest, PartySummaryRow } from '@shared/schemas/party-summary'

/**
 * Cari özet sorgusu; yalnızca okur. Bakiye ve borç/alacak cari hareketlerinden (ekstre ile aynı
 * kaynak), fatura tutarları onaylı ve iptal edilmemiş faturalardan, tahsilat/ödeme hareket türünden
 * gelir. Uçlar dahildir. Dönemde hareketi olmayan ve dönem başı bakiyesi sıfır olan cari listelenmez.
 */
export class PartySummaryRepository {
  constructor(private readonly db: Database.Database) {}

  rows({ startDate, endDate, type, status }: PartySummaryRequest): PartySummaryRow[] {
    const typeFilter =
      type === undefined
        ? ''
        : type === 'BOTH'
          ? `AND p.type = 'BOTH'`
          : `AND p.type IN (@type, 'BOTH')`
    const statusFilter =
      status === 'active'
        ? 'AND p.is_active = 1'
        : status === 'passive'
          ? 'AND p.is_active = 0'
          : ''
    const rows = this.db
      .prepare(
        `WITH mv AS (
           SELECT account_party_id AS pid,
             SUM(CASE WHEN date < @start THEN debit_amount - credit_amount ELSE 0 END) AS opening,
             SUM(CASE WHEN date BETWEEN @start AND @end THEN debit_amount ELSE 0 END) AS debit,
             SUM(CASE WHEN date BETWEEN @start AND @end THEN credit_amount ELSE 0 END) AS credit,
             SUM(CASE WHEN date BETWEEN @start AND @end AND movement_type = 'COLLECTION'
                      THEN credit_amount ELSE 0 END) AS collections,
             SUM(CASE WHEN date BETWEEN @start AND @end AND movement_type = 'PAYMENT'
                      THEN debit_amount ELSE 0 END) AS payments,
             SUM(CASE WHEN date BETWEEN @start AND @end THEN 1 ELSE 0 END) AS moved
           FROM AccountMovement GROUP BY account_party_id
         ),
         inv AS (
           SELECT account_party_id AS pid,
             SUM(CASE WHEN type = 'SALES' THEN CASE WHEN is_return = 1 THEN -grand_total ELSE grand_total END ELSE 0 END) AS sales,
             SUM(CASE WHEN type = 'SALES' AND is_return = 0 THEN 1 ELSE 0 END) AS salesCount,
             SUM(CASE WHEN type = 'PURCHASE' THEN CASE WHEN is_return = 1 THEN -grand_total ELSE grand_total END ELSE 0 END) AS purchases,
             SUM(CASE WHEN type = 'PURCHASE' AND is_return = 0 THEN 1 ELSE 0 END) AS purchaseCount
           FROM Invoice
           WHERE status = 'ISSUED' AND issue_date BETWEEN @start AND @end
           GROUP BY account_party_id
         )
         SELECT p.id AS accountPartyId, p.code, p.name, p.type, p.is_active AS active,
                COALESCE(mv.opening, 0) AS opening, COALESCE(mv.debit, 0) AS debit,
                COALESCE(mv.credit, 0) AS credit, COALESCE(mv.collections, 0) AS collections,
                COALESCE(mv.payments, 0) AS payments,
                COALESCE(inv.sales, 0) AS sales, COALESCE(inv.salesCount, 0) AS salesCount,
                COALESCE(inv.purchases, 0) AS purchases,
                COALESCE(inv.purchaseCount, 0) AS purchaseCount
           FROM AccountParty p
           LEFT JOIN mv ON mv.pid = p.id
           LEFT JOIN inv ON inv.pid = p.id
          WHERE (COALESCE(mv.moved, 0) > 0 OR COALESCE(mv.opening, 0) <> 0)
            ${typeFilter} ${statusFilter}
          ORDER BY p.name COLLATE NOCASE, p.id`
      )
      .all({ start: startDate, end: endDate, type: type ?? null }) as (Omit<
      PartySummaryRow,
      'isActive' | 'closing'
    > & { active: 0 | 1 })[]
    return rows.map(({ active, ...r }) => ({
      ...r,
      isActive: active === 1,
      closing: r.opening + r.debit - r.credit
    }))
  }
}
