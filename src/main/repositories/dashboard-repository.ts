import type Database from 'better-sqlite3'
import type { ActivityKind, DashboardSummary, RecentActivity } from '@shared/schemas/dashboard'

interface ActivityRow {
  key: string
  kind: ActivityKind
  date: string
  party_name: string
  amount: number
  reference: string | null
}

/** Ana sayfa özet sorguları: yalnızca okur, hareket ve fatura kayıtlarından türetir. */
export class DashboardRepository {
  constructor(private readonly db: Database.Database) {}

  summary(): DashboardSummary {
    const invoiceSum = this.db.prepare(
      `SELECT COALESCE(SUM(grand_total), 0) AS total FROM Invoice WHERE type = ? AND status = 'ISSUED'`
    )
    const sales = invoiceSum.get('SALES') as { total: number }
    const purchases = invoiceSum.get('PURCHASE') as { total: number }
    const cash = this.db
      .prepare('SELECT COALESCE(SUM(balance), 0) AS total FROM CashAccount')
      .get() as {
      total: number
    }
    const parties = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN borc_bakiye - alacak_bakiye > 0 THEN borc_bakiye - alacak_bakiye END), 0) AS receivable,
           COALESCE(SUM(CASE WHEN alacak_bakiye - borc_bakiye > 0 THEN alacak_bakiye - borc_bakiye END), 0) AS payable
         FROM AccountParty`
      )
      .get() as { receivable: number; payable: number }
    return {
      totalSales: sales.total,
      totalPurchases: purchases.total,
      cashAssets: cash.total,
      totalReceivable: parties.receivable,
      totalPayable: parties.payable
    }
  }

  /** Onaylı faturalar ve nakit hareketleri; tarihe, sonra kayıt zamanına göre yeniden eskiye. */
  recentActivities(limit: number): RecentActivity[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT 'INVOICE-' || i.id AS key,
                  CASE i.type WHEN 'SALES' THEN 'SALES_INVOICE' ELSE 'PURCHASE_INVOICE' END AS kind,
                  i.issue_date AS date, p.name AS party_name, i.grand_total AS amount,
                  i.invoice_number AS reference, i.created_at AS created_at, i.id AS id, 1 AS src
             FROM Invoice i JOIN AccountParty p ON p.id = i.account_party_id
            WHERE i.status = 'ISSUED'
           UNION ALL
           SELECT 'CASH-' || m.id,
                  CASE m.type WHEN 'IN' THEN 'COLLECTION' ELSE 'PAYMENT' END,
                  m.date, COALESCE(p.name, a.name), m.amount,
                  NULL, m.created_at, m.id, 2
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
      reference: r.reference
    }))
  }
}
