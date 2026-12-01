import type Database from 'better-sqlite3'
import type {
  ActivityKind,
  CriticalStock,
  CriticalStockItem,
  DashboardSummary,
  MonthlyTotals,
  PeriodSales,
  RecentActivity
} from '@shared/schemas/dashboard'
import type { DateRange } from '@shared/utils/period'

interface ActivityRow {
  key: string
  kind: ActivityKind
  date: string
  party_name: string
  amount: number
  reference: string | null
  invoice_id: number | null
  party_id: number | null
  cash_account_id: number | null
}

export interface DueInvoiceRow {
  id: number
  invoiceNumber: string | null
  type: 'SALES' | 'PURCHASE'
  partyId: number
  partyName: string
  dueDate: string
  dueDateMissing: 0 | 1
  grandTotal: number
}

export interface SalesInvoiceRow {
  id: number
  partyId: number
  status: 'DRAFT' | 'ISSUED' | 'CANCELLED'
  grandTotal: number
}

/** Ana sayfa özet sorguları: yalnızca okur, hareket ve fatura kayıtlarından türetir. */
export class DashboardRepository {
  constructor(private readonly db: Database.Database) {}

  /**
   * KPI'lar. Cari ve kasa bakiyeleri kart alanlarından değil hareketlerden toplanır (FR-09, FR-42).
   * Virman iki hesap arasında sıfırlandığı için toplam kasa/banka mevcudunu değiştirmez.
   */
  summary(period: DateRange, previous: DateRange): DashboardSummary {
    const invoiceSum = this.db.prepare(
      `SELECT COALESCE(SUM(grand_total), 0) AS total FROM Invoice WHERE type = ? AND status = 'ISSUED'`
    )
    const sales = invoiceSum.get('SALES') as { total: number }
    const purchases = invoiceSum.get('PURCHASE') as { total: number }
    const cash = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN a.type = 'CASH' THEN m.signed END), 0) AS cash,
           COALESCE(SUM(CASE WHEN a.type = 'BANK' THEN m.signed END), 0) AS bank,
           COALESCE(SUM(CASE WHEN a.type = 'POS' THEN m.signed END), 0) AS pos
         FROM (
           SELECT cash_account_id, CASE type WHEN 'IN' THEN amount ELSE -amount END AS signed
             FROM CashMovement
         ) m
         JOIN CashAccount a ON a.id = m.cash_account_id`
      )
      .get() as { cash: number; bank: number; pos: number }
    const parties = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN net > 0 THEN net END), 0) AS receivable,
           COALESCE(SUM(CASE WHEN net < 0 THEN -net END), 0) AS payable
         FROM (
           SELECT SUM(debit_amount - credit_amount) AS net
             FROM AccountMovement
            GROUP BY account_party_id
         )`
      )
      .get() as { receivable: number; payable: number }
    return {
      totalSales: sales.total,
      totalPurchases: purchases.total,
      cashAssets: cash.cash + cash.bank + cash.pos,
      cashByType: { cash: cash.cash, bank: cash.bank, pos: cash.pos },
      totalReceivable: parties.receivable,
      totalPayable: parties.payable,
      period: this.periodSales(period),
      previousPeriod: this.periodSales(previous)
    }
  }

  /** Dönem cirosu: onaylı satış faturaları, fatura tarihine göre; iptal ve taslak hariç. */
  periodSales({ startDate, endDate }: DateRange): PeriodSales {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(subtotal), 0) AS net, COALESCE(SUM(grand_total), 0) AS gross,
                COUNT(*) AS n
           FROM Invoice
          WHERE type = 'SALES' AND status = 'ISSUED' AND issue_date BETWEEN ? AND ?`
      )
      .get(startDate, endDate) as { net: number; gross: number; n: number }
    return { startDate, endDate, netSales: row.net, grossSales: row.gross, invoiceCount: row.n }
  }

  /**
   * Aylık satış (onaylı satış faturası, KDV hariç) ve nakit giriş/çıkışı (virman ve açılış hariç).
   * `months` sırasıyla döner; hareketi olmayan ay sıfırdır.
   */
  monthlyTotals(range: DateRange, months: readonly string[]): MonthlyTotals[] {
    const sales = this.db
      .prepare(
        `SELECT substr(issue_date, 1, 7) AS month, SUM(subtotal) AS total
           FROM Invoice
          WHERE type = 'SALES' AND status = 'ISSUED' AND issue_date BETWEEN ? AND ?
          GROUP BY month`
      )
      .all(range.startDate, range.endDate) as { month: string; total: number }[]
    const cash = this.db
      .prepare(
        `SELECT substr(date, 1, 7) AS month,
                SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END) AS cash_in,
                SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END) AS cash_out
           FROM CashMovement
          WHERE transfer_ref IS NULL AND is_opening = 0 AND date BETWEEN ? AND ?
          GROUP BY month`
      )
      .all(range.startDate, range.endDate) as { month: string; cash_in: number; cash_out: number }[]
    const salesBy = new Map(sales.map((r) => [r.month, r.total]))
    const cashBy = new Map(cash.map((r) => [r.month, r]))
    return months.map((month) => ({
      month,
      sales: salesBy.get(month) ?? 0,
      cashIn: cashBy.get(month)?.cash_in ?? 0,
      cashOut: cashBy.get(month)?.cash_out ?? 0
    }))
  }

  /** Aralıktaki satış faturaları (her durum); ödeme durumu servis katmanında kalan tutardan çıkar. */
  salesInvoicesInRange(range: DateRange): SalesInvoiceRow[] {
    return this.db
      .prepare(
        `SELECT id, account_party_id AS partyId, status, grand_total AS grandTotal
           FROM Invoice
          WHERE type = 'SALES' AND issue_date BETWEEN ? AND ?`
      )
      .all(range.startDate, range.endDate) as SalesInvoiceRow[]
  }

  /**
   * Vadesi `until` gününe kadar (dahil) olan onaylı faturalar; vade yoksa düzenleme tarihi esas
   * alınır (peşin). Kalan tutar servis katmanında düşülür.
   */
  issuedDueUntil(until: string): DueInvoiceRow[] {
    return this.db
      .prepare(
        `SELECT i.id, i.invoice_number AS invoiceNumber, i.type, i.account_party_id AS partyId,
                p.name AS partyName, COALESCE(i.due_date, i.issue_date) AS dueDate,
                i.due_date IS NULL AS dueDateMissing, i.grand_total AS grandTotal
           FROM Invoice i JOIN AccountParty p ON p.id = i.account_party_id
          WHERE i.status = 'ISSUED' AND COALESCE(i.due_date, i.issue_date) <= ?
          ORDER BY dueDate, i.id`
      )
      .all(until) as DueInvoiceRow[]
  }

  /**
   * Kritik stoktaki aktif ürünler: kritik seviye tanımlı (> 0) ve stok bu seviyede ya da altında,
   * veya stok eksiye düşmüş. Stok, ürün kartındaki alandan değil stok hareketlerinden türetilir.
   * Kritik seviyenin en çok altına inmiş olan önce.
   */
  criticalStock(limit: number): CriticalStock {
    const base = `
      SELECT p.id AS productId, p.code, p.name, p.unit, p.critical_stock_level AS criticalLevel,
             COALESCE(SUM(CASE m.type WHEN 'IN' THEN m.quantity ELSE -m.quantity END), 0) AS stock
        FROM Product p LEFT JOIN StockMovement m ON m.product_id = p.id
       WHERE p.is_active = 1
       GROUP BY p.id
      HAVING (p.critical_stock_level > 0 AND stock <= p.critical_stock_level) OR stock < 0`
    const items = this.db
      .prepare(`${base} ORDER BY stock - criticalLevel, name LIMIT ?`)
      .all(limit) as CriticalStockItem[]
    const { total } = this.db.prepare(`SELECT COUNT(*) AS total FROM (${base})`).get() as {
      total: number
    }
    return { items, total }
  }

  /** Onaylı faturalar ve nakit hareketleri; tarihe, sonra kayıt zamanına göre yeniden eskiye. */
  recentActivities(limit: number): RecentActivity[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT 'INVOICE-' || i.id AS key,
                  CASE i.type WHEN 'SALES' THEN 'SALES_INVOICE' ELSE 'PURCHASE_INVOICE' END AS kind,
                  i.issue_date AS date, p.name AS party_name, i.grand_total AS amount,
                  i.invoice_number AS reference, i.created_at AS created_at, i.id AS id, 1 AS src,
                  i.id AS invoice_id, i.account_party_id AS party_id, NULL AS cash_account_id
             FROM Invoice i JOIN AccountParty p ON p.id = i.account_party_id
            WHERE i.status = 'ISSUED'
           UNION ALL
           SELECT 'CASH-' || m.id,
                  CASE m.type WHEN 'IN' THEN 'COLLECTION' ELSE 'PAYMENT' END,
                  m.date, COALESCE(p.name, a.name), m.amount,
                  NULL, m.created_at, m.id, 2,
                  NULL, m.account_party_id, m.cash_account_id
             FROM CashMovement m
             JOIN CashAccount a ON a.id = m.cash_account_id
             LEFT JOIN AccountParty p ON p.id = m.account_party_id
            WHERE m.transfer_ref IS NULL AND m.is_opening = 0
         )
         ORDER BY date DESC, created_at DESC, src DESC, id DESC
         LIMIT ?`
      )
      .all(limit) as ActivityRow[]
    return rows.map((r) => ({
      key: r.key,
      kind: r.kind,
      date: r.date,
      partyName: r.party_name,
      amount: r.amount,
      reference: r.reference,
      invoiceId: r.invoice_id,
      accountPartyId: r.party_id,
      cashAccountId: r.cash_account_id
    }))
  }
}
