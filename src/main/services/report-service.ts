import type Database from 'better-sqlite3'
import type { IpcResponse } from '@shared/ipc/contract'
import { profitLossRequestSchema, type ProfitLossRequest } from '@shared/schemas/report'
import type { SessionStore } from '../auth/session-store'
import { ReportRepository } from '../repositories/report-repository'

/** Finansal raporlar. Karar desteğidir; resmî muhasebe değildir. */
export class ReportService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new ReportRepository(db)
  ) {}

  /** Brüt kar = satış - alış (KDV dahil genel toplamlar); KDV farkı = hesaplanan - indirilecek. */
  getProfitLossReport(request: ProfitLossRequest): IpcResponse<'report:get-profit-loss'> {
    this.session.require()
    const range = profitLossRequestSchema.parse(request)
    const t = this.repo.totals(range)
    return {
      startDate: range.startDate,
      endDate: range.endDate,
      ...t,
      netVatPosition: t.totalVatCollected - t.totalVatPaid,
      grossProfit: t.totalSales - t.totalPurchases
    }
  }
}
