import type Database from 'better-sqlite3'
import { CHEQUE_KIND_LABELS } from '@shared/constants/cheque'
import type { IpcResponse } from '@shared/ipc/contract'
import { CASHFLOW_HORIZON_DAYS } from '@shared/schemas/cashflow'
import { toDateOnly } from '@shared/utils/date'
import { addDays } from '@shared/utils/period'
import type { SessionStore } from '../auth/session-store'
import { type PlannedInvoice, projectCash } from '../domain/cash-projection'
import { loadOpenDues } from '../domain/watchlist'

/**
 * Nakit akışı (FR-46). Planlı tahsilat/ödemeler ana sayfadaki vade bloğu ve vade uyarısıyla aynı
 * kaynaktan gelir (`loadOpenDues`: açık onaylı faturaların kalan tutarı, fatura listesiyle aynı kural);
 * buna portföydeki alınan ve verilmiş açık çek/senetler vade günlerinde eklenir.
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
    const invoices: PlannedInvoice[] = loadOpenDues(this.db, today, CASHFLOW_HORIZON_DAYS).map(
      (d) => ({
        invoiceId: d.invoiceId,
        chequeId: null,
        invoiceNumber: d.invoiceNumber,
        type: d.type,
        accountPartyId: d.accountPartyId,
        partyName: d.partyName,
        dueDate: d.dueDate,
        dueDateMissing: d.dueDateMissing,
        remaining: d.remaining
      })
    )
    const cheques = this.db
      .prepare(
        `SELECT c.id, c.kind, c.document_number AS no, c.direction, c.account_party_id AS partyId,
                p.name AS partyName, c.due_date AS dueDate, c.amount
           FROM Cheque c JOIN AccountParty p ON p.id = c.account_party_id
          WHERE c.status IN ('PORTFOLIO', 'ISSUED') AND c.due_date <= ?`
      )
      .all(addDays(today, CASHFLOW_HORIZON_DAYS)) as {
      id: number
      kind: 'CHEQUE' | 'NOTE'
      no: string
      direction: 'RECEIVED' | 'ISSUED'
      partyId: number
      partyName: string
      dueDate: string
      amount: number
    }[]
    for (const c of cheques) {
      invoices.push({
        invoiceId: null,
        chequeId: c.id,
        invoiceNumber: `${CHEQUE_KIND_LABELS[c.kind]} ${c.no}`,
        type: c.direction === 'RECEIVED' ? 'SALES' : 'PURCHASE',
        accountPartyId: c.partyId,
        partyName: c.partyName,
        dueDate: c.dueDate,
        dueDateMissing: false,
        remaining: c.amount
      })
    }
    return projectCash({ today, horizonDays: CASHFLOW_HORIZON_DAYS, opening, invoices })
  }
}
