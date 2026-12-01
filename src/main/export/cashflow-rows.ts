import type { CashProjection } from '@shared/schemas/cashflow'
import type { ExportColumn } from './export-format'

/**
 * Nakit akışının dışa aktarma satırı. Tek tabloda: her gün bir "Gün" satırı (gün başı, giriş, çıkış,
 * gün sonu), altında o günün fatura satırları; en altta vadesi geçmişler ve "gerçekleşirse" bakiyesi
 * (ekrandaki bilgi satırı). Tutarlar kuruştur.
 */
export interface CashflowExportRow {
  date: string | null
  kind: string
  invoiceNumber: string | null
  partyName: string | null
  opening: number | null
  inflow: number | null
  outflow: number | null
  closing: number | null
}

export const CASHFLOW_COLUMNS: readonly ExportColumn<CashflowExportRow>[] = [
  { header: 'Tarih', type: 'date', value: (r) => r.date },
  { header: 'Satır', type: 'text', value: (r) => r.kind, width: 30 },
  { header: 'Fatura no', type: 'text', value: (r) => r.invoiceNumber, width: 14 },
  { header: 'Cari', type: 'text', value: (r) => r.partyName, width: 32 },
  { header: 'Gün başı', type: 'money', value: (r) => r.opening },
  { header: 'Planlı tahsilat', type: 'money', value: (r) => r.inflow },
  { header: 'Planlı ödeme', type: 'money', value: (r) => r.outflow },
  { header: 'Gün sonu', type: 'money', value: (r) => r.closing }
]

const EMPTY = {
  invoiceNumber: null,
  partyName: null,
  opening: null,
  inflow: null,
  outflow: null,
  closing: null
} as const

export function cashflowExportRows(p: CashProjection): CashflowExportRow[] {
  const rows: CashflowExportRow[] = []
  for (const d of p.days) {
    rows.push({
      date: d.date,
      kind: 'Gün',
      invoiceNumber: null,
      partyName: null,
      opening: d.opening,
      inflow: d.inflow,
      outflow: d.outflow,
      closing: d.closing
    })
    for (const item of d.items) {
      const sales = item.type === 'SALES'
      rows.push({
        ...EMPTY,
        date: d.date,
        kind: `${sales ? 'Tahsilat' : 'Ödeme'}${item.dueDateMissing ? ' (vade yok)' : ''}`,
        invoiceNumber: item.invoiceNumber,
        partyName: item.partyName,
        inflow: sales ? item.amount : null,
        outflow: sales ? null : item.amount
      })
    }
  }
  const o = p.overdue
  if (o.receivableCount > 0) {
    rows.push({
      ...EMPTY,
      date: null,
      kind: `Vadesi geçmiş tahsilat (${String(o.receivableCount)} fatura)`,
      inflow: o.receivable
    })
  }
  if (o.payableCount > 0) {
    rows.push({
      ...EMPTY,
      date: null,
      kind: `Vadesi geçmiş ödeme (${String(o.payableCount)} fatura)`,
      outflow: o.payable
    })
  }
  if (o.receivableCount > 0 || o.payableCount > 0) {
    rows.push({
      ...EMPTY,
      date: p.endDate,
      kind: 'Gecikmişler gerçekleşirse',
      closing: o.closingIfSettled
    })
  }
  return rows
}
