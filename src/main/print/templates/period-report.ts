import { GROSS_PROFIT_NOTE, PROFIT_NOTE } from '@shared/constants/report-notes'
import type { CompanyInfo } from '@shared/schemas/company'
import type { CashAccountPeriod, PeriodReport } from '@shared/schemas/report'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'
import { profitText, vatText } from '../../export/report-lines'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'
import {
  moneyOrDash,
  type PrintColumn,
  renderEmpty,
  renderSummary,
  renderTable
} from './report-table'

const ACCOUNT_TYPE_LABELS: Record<CashAccountPeriod['type'], string> = {
  CASH: 'Kasa',
  BANK: 'Banka',
  POS: 'POS'
}

interface SideRow {
  label: string
  net: number
  vat: number
  gross: number
  count: number
}

const SIDE_COLUMNS: readonly PrintColumn<SideRow>[] = [
  { header: 'Kalem', cell: (r) => r.label },
  { header: 'KDV hariç', numeric: true, cell: (r) => formatTL(r.net) },
  { header: 'KDV', numeric: true, cell: (r) => formatTL(r.vat) },
  { header: 'KDV dahil', numeric: true, cell: (r) => formatTL(r.gross) },
  { header: 'Adet', numeric: true, cell: (r) => String(r.count) }
]

type AccountRow = Pick<
  CashAccountPeriod,
  'opening' | 'openingEntries' | 'inflow' | 'outflow' | 'transferIn' | 'transferOut' | 'closing'
> & { label: string }

const ACCOUNT_COLUMNS: readonly PrintColumn<AccountRow>[] = [
  { header: 'Hesap', cell: (r) => r.label },
  { header: 'Dönem başı', numeric: true, cell: (r) => formatTL(r.opening) },
  { header: 'Açılış', numeric: true, cell: (r) => moneyOrDash(r.openingEntries) },
  { header: 'Giriş', numeric: true, cell: (r) => moneyOrDash(r.inflow) },
  { header: 'Çıkış', numeric: true, cell: (r) => moneyOrDash(r.outflow) },
  { header: 'Virman giriş', numeric: true, cell: (r) => moneyOrDash(r.transferIn) },
  { header: 'Virman çıkış', numeric: true, cell: (r) => moneyOrDash(r.transferOut) },
  { header: 'Dönem sonu', numeric: true, cell: (r) => formatTL(r.closing) }
]

/**
 * Dönem raporu (S7-A1.3): ekrandaki tarih aralığıyla aynı veri. Gelir/gider (onaylı faturalar),
 * gelir−gider farkı, KDV durumu ve kasa/banka hesaplarının dönem hareketi. Durumlar metinle yazılır.
 */
export function renderPeriodReport(
  company: CompanyInfo,
  report: PeriodReport,
  now: Date
): PrintDocument {
  const period = `${formatDate(report.startDate)} – ${formatDate(report.endDate)}`
  const sides: SideRow[] = [
    { label: 'Satış (gelir)', ...report.income, count: report.income.invoiceCount },
    { label: 'Alış (gider)', ...report.expense, count: report.expense.invoiceCount },
    {
      label: 'Fatura dışı gelir',
      net: report.other.income,
      vat: 0,
      gross: report.other.income,
      count: report.other.incomeCount
    },
    {
      label: 'Fatura dışı gider',
      net: report.other.expense,
      vat: 0,
      gross: report.other.expense,
      count: report.other.expenseCount
    }
  ]
  const accounts: AccountRow[] = report.cash.accounts.map((a) => ({
    ...a,
    label: `${ACCOUNT_TYPE_LABELS[a.type]}: ${a.name}${a.isActive ? '' : ' (pasif)'}`
  }))
  const cashTotal: AccountRow = {
    label: 'Toplam (virmanlar hariç)',
    opening: report.cash.opening,
    openingEntries: report.cash.openingEntries,
    inflow: report.cash.inflow,
    outflow: report.cash.outflow,
    transferIn: 0,
    transferOut: 0,
    closing: report.cash.closing
  }
  const bodyHtml = `
${renderCompanyHeader(company)}
<h2>Dönem raporu</h2>
<p class="muted">Dönem: ${escapeHtml(period)}</p>
${report.isEmpty ? renderEmpty('Bu dönemde onaylı fatura veya kasa/banka hareketi yok.') : ''}
<h2>Gelir ve gider</h2>
${renderTable('Gelir ve gider', SIDE_COLUMNS, sides)}
${renderSummary('Fark ve KDV', [
  [profitText(report.profit), formatTL(report.profit)],
  ['Hesaplanan KDV', formatTL(report.vat.collected)],
  ['İndirilecek KDV', formatTL(report.vat.paid)],
  [vatText(report.vat.net), formatTL(report.vat.net)]
])}
<p class="muted">${escapeHtml(PROFIT_NOTE)}</p>
${renderSummary('Brüt kâr', [
  ['Satış, maliyeti kayıtlı (KDV hariç)', formatTL(report.grossProfit.salesNet)],
  ['Satılan mal maliyeti', formatTL(report.grossProfit.cost)],
  ['Brüt kâr', formatTL(report.grossProfit.profit)],
  ['Maliyeti kayıtlı olmayan satış (kâra girmez)', formatTL(report.grossProfit.unknownNet)]
])}
<p class="muted">${escapeHtml(GROSS_PROFIT_NOTE)}</p>
<h2>Kasa ve banka</h2>
${
  accounts.length === 0
    ? renderEmpty('Kasa/banka hesabı yok.')
    : renderTable('Kasa ve banka', ACCOUNT_COLUMNS, accounts, cashTotal)
}
<p class="doc-footer">Yalnızca onaylı faturalar sayılır; taslak ve iptal edilenler hariçtir. Yazdırma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: `Dönem raporu ${period}`, bodyHtml }
}
