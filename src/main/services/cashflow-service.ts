import type Database from 'better-sqlite3'
import type { IpcResponse } from '@shared/ipc/contract'
import { CASHFLOW_HORIZON_DAYS } from '@shared/schemas/cashflow'
import { toDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { projectCash } from '../domain/cash-projection'
import { loadOpenDues } from '../domain/watchlist'

/**
 * Nakit akışı (FR-46). Planlı tahsilat/ödemeler ana sayfadaki vade bloğu ve vade uyarısıyla aynı
 * kaynaktan gelir (`loadOpenDues`: açık onaylı faturaların kalan tutarı, fatura listesiyle aynı kural).
 * Bugünkü mevcut, bugüne kadarki tüm kasa/banka hareketleridir (ana sayfadaki kasa/banka mevcuduyla aynı).
 */
export class CashflowService {
  constructor(
    private readonly db: Database.Database,
    private readonly session: SessionStore,
    private readonly now: () => Date = () => new Date()
  ) {}

  getProjection(): IpcResponse<'cashflow:get-projection'> {
    this.session.require()
    const today = toDateOnly(this.now().toISOString())
    const { opening } = this.db
      .prepare(
        `SELECT COALESCE(SUM(CASE type WHEN 'IN' THEN amount ELSE -amount END), 0) AS opening
           FROM CashMovement WHERE date <= ?`
      )
      .get(today) as { opening: number }
    const invoices = loadOpenDues(this.db, today, CASHFLOW_HORIZON_DAYS).map((d) => ({
      invoiceId: d.invoiceId,
      invoiceNumber: d.invoiceNumber,
      type: d.type,
      accountPartyId: d.accountPartyId,
      partyName: d.partyName,
      dueDate: d.dueDate,
      dueDateMissing: d.dueDateMissing,
      remaining: d.remaining
    }))
    return projectCash({ today, horizonDays: CASHFLOW_HORIZON_DAYS, opening, invoices })
  }
}
