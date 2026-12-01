import type { AgingReport, AgingRow } from '@shared/schemas/aging'
import type { ExportColumn } from './export-format'

/** Yaşlandırmanın dışa aktarma satırı: iki taraf tek tabloda, "Taraf" sütunuyla ayrılır. */
export interface AgingExportRow extends AgingRow {
  side: 'Alacak' | 'Borç'
  asOfDate: string
}

export const AGING_COLUMNS: readonly ExportColumn<AgingExportRow>[] = [
  { header: 'Taraf', type: 'text', value: (r) => r.side, width: 8 },
  { header: 'Rapor tarihi', type: 'date', value: (r) => r.asOfDate },
  { header: 'Cari kodu', type: 'text', value: (r) => r.code, width: 12 },
  { header: 'Cari', type: 'text', value: (r) => r.name, width: 32 },
  { header: 'Durum', type: 'text', value: (r) => (r.isActive ? 'Aktif' : 'Pasif'), width: 8 },
  { header: 'Vadesi gelmemiş', type: 'money', value: (r) => r.buckets.current },
  { header: '1-30 gün', type: 'money', value: (r) => r.buckets.d1_30 },
  { header: '31-60 gün', type: 'money', value: (r) => r.buckets.d31_60 },
  { header: '61-90 gün', type: 'money', value: (r) => r.buckets.d61_90 },
  { header: '90+ gün', type: 'money', value: (r) => r.buckets.d90plus },
  { header: 'Avans', type: 'money', value: (r) => r.advance },
  { header: 'Toplam', type: 'money', value: (r) => r.total },
  { header: 'Açık fatura', type: 'number', value: (r) => r.openInvoiceCount },
  { header: 'En eski gecikme (gün)', type: 'number', value: (r) => r.maxDaysOverdue }
]

export function agingExportRows(report: AgingReport): AgingExportRow[] {
  const tag =
    (side: AgingExportRow['side']) =>
    (row: AgingRow): AgingExportRow => ({
      ...row,
      side,
      asOfDate: report.asOfDate
    })
  return [...report.receivable.rows.map(tag('Alacak')), ...report.payable.rows.map(tag('Borç'))]
}
