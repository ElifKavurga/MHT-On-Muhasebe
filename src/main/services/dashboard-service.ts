import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  CHART_MONTHS,
  INVOICE_CHART_STATUSES,
  type InvoiceChartStatus,
  RECENT_ACTIVITY_LIMIT
} from '@shared/schemas/dashboard'
import { toDateOnly } from '@shared/utils/date'
import { lastMonths, monthRange, previousMonthToDate, previousPeriod } from '@shared/utils/period'
import type { SessionStore } from '../auth/session-store'
import { DashboardRepository, type SalesInvoiceRow } from '../repositories/dashboard-repository'
import { InvoiceRepository } from '../repositories/invoice-repository'

/** Ana sayfa özetleri. Karar desteğidir; resmî muhasebe değildir. */
export class DashboardService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new DashboardRepository(db),
    private readonly now: () => Date = () => new Date(),
    private readonly invoices = new InvoiceRepository(db)
  ) {}

  private today(): string {
    return toDateOnly(this.now().toISOString())
  }

  /**
   * Dönem verilmezse bugünün (Türkiye saati) içinde bulunduğu takvim ayı kullanılır ve geçen ayın
   * aynı günleriyle karşılaştırılır (ay başında eksik ay, tam geçen ayla kıyaslanmasın). Dönem
   * verilirse hemen önceki eşdeğer dönemle karşılaştırılır.
   */
  getSummaryStats(
    request?: IpcRequest<'dashboard:get-summary'>
  ): IpcResponse<'dashboard:get-summary'> {
    this.session.require()
    if (request) return this.repo.summary(request, previousPeriod(request))
    const today = this.today()
    return this.repo.summary(monthRange(today), previousMonthToDate(today))
  }

  /**
   * Bu ay dahil son 12 ayın aylık satış ve nakit akışı ile satış faturalarının durum dağılımı.
   * Ödeme durumu fatura listesi ve cari detayıyla aynı kalan tutar kuralından türetilir.
   */
  getCharts(): IpcResponse<'dashboard:get-charts'> {
    this.session.require()
    const { months, ...range } = lastMonths(this.today(), CHART_MONTHS)
    return {
      ...range,
      months: this.repo.monthlyTotals(range, months),
      invoiceStatus: this.statusCounts(this.repo.salesInvoicesInRange(range))
    }
  }

  private statusCounts(
    rows: SalesInvoiceRow[]
  ): IpcResponse<'dashboard:get-charts'>['invoiceStatus'] {
    const issuedParties = [
      ...new Set(rows.filter((r) => r.status === 'ISSUED').map((r) => r.partyId))
    ]
    const remaining = this.invoices.remainingByInvoice(issuedParties)
    const totals = new Map<InvoiceChartStatus, { count: number; amount: number }>(
      INVOICE_CHART_STATUSES.map((s) => [s, { count: 0, amount: 0 }])
    )
    for (const row of rows) {
      const bucket = totals.get(chartStatus(row, remaining.get(row.id) ?? 0))
      if (!bucket) continue
      bucket.count += 1
      bucket.amount += row.grandTotal
    }
    return INVOICE_CHART_STATUSES.map((status) => ({
      status,
      ...(totals.get(status) ?? { count: 0, amount: 0 })
    }))
  }

  getRecentActivities(): IpcResponse<'dashboard:get-recent-activities'> {
    this.session.require()
    return { items: this.repo.recentActivities(RECENT_ACTIVITY_LIMIT) }
  }
}

/** Faturanın grafikteki durumu: taslak/iptal olduğu gibi; onaylıda kalan tutara göre. */
function chartStatus(row: SalesInvoiceRow, remaining: number): InvoiceChartStatus {
  if (row.status === 'DRAFT') return 'DRAFT'
  if (row.status === 'CANCELLED') return 'CANCELLED'
  if (remaining <= 0) return 'PAID'
  return remaining < row.grandTotal ? 'PARTIAL' : 'UNPAID'
}
