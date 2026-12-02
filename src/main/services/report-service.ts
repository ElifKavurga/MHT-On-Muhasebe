import { ProfitRepository } from '../repositories/profit-repository'
import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { partySummaryRequestSchema } from '@shared/schemas/party-summary'
import { productSummaryRequestSchema } from '@shared/schemas/product-summary'
import { periodReportRequestSchema } from '@shared/schemas/report'
import type { SessionStore } from '../auth/session-store'
import { PartySummaryRepository } from '../repositories/party-summary-repository'
import { ProductSummaryRepository } from '../repositories/product-summary-repository'
import { IncomeExpenseRepository } from '../repositories/income-expense-repository'
import { ReportRepository } from '../repositories/report-repository'

/** Finansal raporlar. Karar desteğidir; resmî muhasebe değildir. */
export class ReportService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new ReportRepository(db),
    private readonly parties = new PartySummaryRepository(db),
    private readonly products = new ProductSummaryRepository(db),
    private readonly incomeExpenses = new IncomeExpenseRepository(db),
    private readonly profits = new ProfitRepository(db)
  ) {}

  /**
   * Dönem raporu (FR-43): gelir (onaylı satış), gider (onaylı alış), fatura dışı gelir/gider
   * (FR-34), KDV hariç fark, KDV durumu ve
   * hesap bazında nakit. İptal ve taslak faturalar, nakitte virman ve açılış bakiyesi giriş/çıkış
   * sayılmaz. Fatura tarihi ve hareket tarihi esas alınır.
   */
  getPeriodReport(request: IpcRequest<'report:get-period'>): IpcResponse<'report:get-period'> {
    this.session.require()
    const range = periodReportRequestSchema.parse(request)
    const income = this.repo.invoiceSide('SALES', range)
    const expense = this.repo.invoiceSide('PURCHASE', range)
    const otherIncome = this.incomeExpenses.sideTotal('INCOME', range.startDate, range.endDate)
    const otherExpense = this.incomeExpenses.sideTotal('EXPENSE', range.startDate, range.endDate)
    const gross = this.profits.total(range.startDate, range.endDate)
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
      other: {
        income: otherIncome.total,
        expense: otherExpense.total,
        incomeCount: otherIncome.count,
        expenseCount: otherExpense.count
      },
      profit: income.net - expense.net + otherIncome.total - otherExpense.total,
      grossProfit: {
        salesNet: gross.knownNet,
        cost: gross.cost,
        profit: gross.knownNet - gross.cost,
        unknownNet: gross.unknownNet
      },
      vat: { collected: income.vat, paid: expense.vat, net: income.vat - expense.vat },
      cash: {
        opening: total('opening'),
        openingEntries: total('openingEntries'),
        inflow: total('inflow'),
        outflow: total('outflow'),
        closing: total('closing'),
        accounts
      },
      isEmpty:
        income.invoiceCount + expense.invoiceCount + otherIncome.count + otherExpense.count === 0 &&
        !moved
    }
  }

  /**
   * Cari özet raporu (FR-49): dönem başı bakiye, dönem borç/alacak, dönem sonu bakiye (cari
   * ekstresiyle aynı hareketlerden), dönemin satış/alış faturaları ve tahsilat/ödemeleri.
   */
  getPartySummary(
    request: IpcRequest<'report:get-party-summary'>
  ): IpcResponse<'report:get-party-summary'> {
    this.session.require()
    const filters = partySummaryRequestSchema.parse(request)
    const rows = this.parties.rows(filters)
    const sum = (key: SummedKey): number => rows.reduce((total, r) => total + r[key], 0)
    const totals = {
      opening: sum('opening'),
      debit: sum('debit'),
      credit: sum('credit'),
      closing: sum('closing'),
      sales: sum('sales'),
      salesCount: sum('salesCount'),
      purchases: sum('purchases'),
      purchaseCount: sum('purchaseCount'),
      collections: sum('collections'),
      payments: sum('payments')
    }
    return { startDate: filters.startDate, endDate: filters.endDate, rows, totals }
  }

  /**
   * Ürün özet raporu (FR-49): stok hareketinden dönem başı/giriş/çıkış/dönem sonu ve kritik durum;
   * dönemin satış/alış miktarı ve KDV hariç tutarı. Maliyet ve brüt kâr: FR-18 (S7-A5.2).
   */
  getProductSummary(
    request: IpcRequest<'report:get-product-summary'>
  ): IpcResponse<'report:get-product-summary'> {
    this.session.require()
    const filters = productSummaryRequestSchema.parse(request)
    const rows = this.products.rows(filters)
    return {
      startDate: filters.startDate,
      endDate: filters.endDate,
      rows,
      totals: {
        salesNet: rows.reduce((sum, r) => sum + r.salesNet, 0),
        purchaseNet: rows.reduce((sum, r) => sum + r.purchaseNet, 0),
        cost: rows.reduce((sum, r) => sum + r.cost, 0),
        grossProfit: rows.reduce((sum, r) => sum + r.grossProfit, 0),
        unknownCostNet: rows.reduce((sum, r) => sum + r.unknownCostNet, 0),
        criticalCount: rows.filter((r) => r.isCritical).length
      }
    }
  }
}

type SummedKey = keyof IpcResponse<'report:get-party-summary'>['totals']
