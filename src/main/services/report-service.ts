import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  periodReportRequestSchema,
  profitLossRequestSchema,
  type ProfitLossRequest
} from '@shared/schemas/report'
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

  /**
   * Dönem raporu (FR-43): gelir (onaylı satış), gider (onaylı alış), KDV hariç fark, KDV durumu ve
   * hesap bazında nakit. İptal ve taslak faturalar, nakitte virman ve açılış bakiyesi giriş/çıkış
   * sayılmaz. Fatura tarihi ve hareket tarihi esas alınır.
   */
  getPeriodReport(request: IpcRequest<'report:get-period'>): IpcResponse<'report:get-period'> {
    this.session.require()
    const range = periodReportRequestSchema.parse(request)
    const income = this.repo.invoiceSide('SALES', range)
    const expense = this.repo.invoiceSide('PURCHASE', range)
    const accounts = this.repo.cashByAccount(range)
    const total = (key: 'opening' | 'openingEntries' | 'inflow' | 'outflow' | 'closing'): number =>
      accounts.reduce((sum, a) => sum + a[key], 0)
    const moved = accounts.some(
      (a) => a.inflow + a.outflow + a.transferIn + a.transferOut !== 0 || a.openingEntries !== 0
    )
    return {
      startDate: range.startDate,
      endDate: range.endDate,
      income,
      expense,
      profit: income.net - expense.net,
      vat: { collected: income.vat, paid: expense.vat, net: income.vat - expense.vat },
      cash: {
        opening: total('opening'),
        openingEntries: total('openingEntries'),
        inflow: total('inflow'),
        outflow: total('outflow'),
        closing: total('closing'),
        accounts
      },
      isEmpty: income.invoiceCount + expense.invoiceCount === 0 && !moved
    }
  }
}
