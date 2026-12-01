import type Database from 'better-sqlite3'
import type {
  CashAccountPeriod,
  InvoiceSide,
  PeriodReportRequest,
  ProfitLossReport,
  ProfitLossRequest
} from '@shared/schemas/report'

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

  /** Onaylı faturaların bir türünün dönem toplamları (fatura tarihine göre). */
  invoiceSide(
    type: 'SALES' | 'PURCHASE',
    { startDate, endDate }: PeriodReportRequest
  ): InvoiceSide {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(subtotal), 0) AS net, COALESCE(SUM(vat_total), 0) AS vat,
                COALESCE(SUM(grand_total), 0) AS gross, COUNT(*) AS n
           FROM Invoice
          WHERE type = ? AND status = 'ISSUED' AND issue_date BETWEEN ? AND ?`
      )
      .get(type, startDate, endDate) as { net: number; vat: number; gross: number; n: number }
    return { net: row.net, vat: row.vat, gross: row.gross, invoiceCount: row.n }
  }

  /**
   * Hesap bazında dönem nakit hareketi. Dönem başı, başlangıçtan önceki tüm hareketlerdir (açılış ve
   * virman dahil); dönem içi hareketler açılış, giriş/çıkış ve virman olarak ayrılır. Tüm hesaplar
   * (pasifler dahil) döner; pasif hesabın bakiyesi sıfır değilse toplamda yer almalıdır.
   */
  cashByAccount({ startDate, endDate }: PeriodReportRequest): CashAccountPeriod[] {
    const rows = this.db
      .prepare(
        `SELECT a.id AS accountId, a.name, a.type, a.is_active AS active,
           COALESCE(SUM(CASE WHEN m.date < @start
                             THEN CASE m.type WHEN 'IN' THEN m.amount ELSE -m.amount END END), 0) AS opening,
           COALESCE(SUM(CASE WHEN m.date BETWEEN @start AND @end AND m.is_opening = 1
                             THEN CASE m.type WHEN 'IN' THEN m.amount ELSE -m.amount END END), 0) AS openingEntries,
           COALESCE(SUM(CASE WHEN m.date BETWEEN @start AND @end AND m.is_opening = 0
                              AND m.transfer_ref IS NULL AND m.type = 'IN' THEN m.amount END), 0) AS inflow,
           COALESCE(SUM(CASE WHEN m.date BETWEEN @start AND @end AND m.is_opening = 0
                              AND m.transfer_ref IS NULL AND m.type = 'OUT' THEN m.amount END), 0) AS outflow,
           COALESCE(SUM(CASE WHEN m.date BETWEEN @start AND @end AND m.transfer_ref IS NOT NULL
                              AND m.type = 'IN' THEN m.amount END), 0) AS transferIn,
           COALESCE(SUM(CASE WHEN m.date BETWEEN @start AND @end AND m.transfer_ref IS NOT NULL
                              AND m.type = 'OUT' THEN m.amount END), 0) AS transferOut
         FROM CashAccount a
         LEFT JOIN CashMovement m ON m.cash_account_id = a.id
         GROUP BY a.id
         ORDER BY a.type, a.name, a.id`
      )
      .all({ start: startDate, end: endDate }) as (Omit<
      CashAccountPeriod,
      'isActive' | 'closing'
    > & {
      active: 0 | 1
    })[]
    return rows.map(({ active, ...r }) => ({
      ...r,
      isActive: active === 1,
      closing: r.opening + r.openingEntries + r.inflow - r.outflow + r.transferIn - r.transferOut
    }))
  }
}
