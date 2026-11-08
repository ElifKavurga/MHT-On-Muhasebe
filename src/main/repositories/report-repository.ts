import type Database from 'better-sqlite3'
import type { ProfitLossReport, ProfitLossRequest } from '@shared/schemas/report'

type Totals = Pick<
  ProfitLossReport,
  | 'totalSales'
  | 'totalPurchases'
  | 'totalVatCollected'
  | 'totalVatPaid'
  | 'totalCollections'
  | 'totalPayments'
  | 'invoiceCount'
  | 'cashMovementCount'
>

/** Rapor sorguları: yalnızca okur. Aralık uçları dahildir. */
export class ReportRepository {
  constructor(private readonly db: Database.Database) {}

  totals({ startDate, endDate }: ProfitLossRequest): Totals {
    const inv = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'SALES' THEN grand_total END), 0) AS sales,
           COALESCE(SUM(CASE WHEN type = 'PURCHASE' THEN grand_total END), 0) AS purchases,
           COALESCE(SUM(CASE WHEN type = 'SALES' THEN vat_total END), 0) AS vat_out,
           COALESCE(SUM(CASE WHEN type = 'PURCHASE' THEN vat_total END), 0) AS vat_in,
           COUNT(*) AS n
         FROM Invoice
         WHERE status = 'ISSUED' AND issue_date BETWEEN ? AND ?`
      )
      .get(startDate, endDate) as {
      sales: number
      purchases: number
      vat_out: number
      vat_in: number
      n: number
    }
    const cash = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'IN' THEN amount END), 0) AS collections,
           COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount END), 0) AS payments,
           COUNT(*) AS n
         FROM CashMovement
         WHERE transfer_ref IS NULL AND is_opening = 0 AND date BETWEEN ? AND ?`
      )
      .get(startDate, endDate) as { collections: number; payments: number; n: number }
    return {
      totalSales: inv.sales,
      totalPurchases: inv.purchases,
      totalVatCollected: inv.vat_out,
      totalVatPaid: inv.vat_in,
      totalCollections: cash.collections,
      totalPayments: cash.payments,
      invoiceCount: inv.n,
      cashMovementCount: cash.n
    }
  }
}
