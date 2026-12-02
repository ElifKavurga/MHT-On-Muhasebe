import type { AgingReport, AgingRow, AgingSide } from '@shared/schemas/aging'
import type { CompanyInfo } from '@shared/schemas/company'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'
import { moneyOrDash, type PrintColumn, renderEmpty, renderTable } from './report-table'

const SIDE_TITLES: Record<AgingSide, string> = {
  receivable: 'Alacak yaşlandırma',
  payable: 'Borç yaşlandırma'
}

type Row = Pick<AgingRow, 'name' | 'buckets' | 'advance' | 'total'> & {
  openInvoiceCount: number | null
  maxDaysOverdue: number | null
}

/** Sütunlar Excel dışa aktarmasıyla aynı adlarla (dilimler vade tarihine göre gecikme günü). */
const COLUMNS: readonly PrintColumn<Row>[] = [
  { header: 'Cari', cell: (r) => r.name },
  { header: 'Vadesi gelmemiş', numeric: true, cell: (r) => moneyOrDash(r.buckets.current) },
  { header: '1-30 gün', numeric: true, cell: (r) => moneyOrDash(r.buckets.d1_30) },
  { header: '31-60 gün', numeric: true, cell: (r) => moneyOrDash(r.buckets.d31_60) },
  { header: '61-90 gün', numeric: true, cell: (r) => moneyOrDash(r.buckets.d61_90) },
  { header: '90+ gün', numeric: true, cell: (r) => moneyOrDash(r.buckets.d90plus) },
  { header: 'Avans', numeric: true, cell: (r) => moneyOrDash(r.advance) },
  { header: 'Toplam', numeric: true, cell: (r) => formatTL(r.total) },
  {
    header: 'En eski gecikme',
    numeric: true,
    cell: (r) =>
      r.maxDaysOverdue === null
        ? '—'
        : r.maxDaysOverdue > 0
          ? `${String(r.maxDaysOverdue)} gün`
          : 'Vadesi gelmedi'
  }
]

/**
 * Alacak veya borç yaşlandırma (S7-A1.3): ekranda seçili taraf ve rapor tarihiyle aynı veri;
 * en altta toplam satırı. Gecikme metinle yazılır (renk yok).
 */
export function renderAging(
  company: CompanyInfo,
  report: AgingReport,
  side: AgingSide,
  now: Date
): PrintDocument {
  const sideReport = report[side]
  const rows: Row[] = sideReport.rows.map((r) => ({
    ...r,
    name: `${r.name}${r.isActive ? '' : ' (pasif)'}`
  }))
  const { advance, total, ...buckets } = sideReport.totals
  const totalRow: Row = {
    name: 'Toplam',
    buckets,
    advance,
    total,
    openInvoiceCount: null,
    maxDaysOverdue: null
  }
  const title = SIDE_TITLES[side]
  const asOf = formatDate(report.asOfDate)
  const bodyHtml = `
${renderCompanyHeader(company)}
<h2>${title}</h2>
<p class="muted">${escapeHtml(asOf)} itibarıyla, vade tarihine göre gecikme. Avans: faturalara dağıtıldıktan sonra artan ${side === 'receivable' ? 'tahsilat' : 'ödeme'}.</p>
${
  rows.length === 0
    ? renderEmpty(side === 'receivable' ? 'Açık alacak yok.' : 'Açık borç yok.')
    : renderTable(title, COLUMNS, rows, totalRow)
}
<p class="doc-footer">Yazdırma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: `${title} ${asOf}`, bodyHtml }
}
