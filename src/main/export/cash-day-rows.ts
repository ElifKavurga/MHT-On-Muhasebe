import {
  CASH_DAY_IN_KINDS,
  CASH_DAY_KINDS,
  CASH_DAY_KIND_LABELS,
  type CashDayReport
} from '@shared/schemas/cash-day'
import type { ExportColumn } from './export-format'

/**
 * Gün sonu kasa raporunun dışa aktarma satırı. Tek tabloda, "Bölüm" sütunuyla: hesap başına özet
 * (gün başı, giriş, çıkış, gün sonu), seçimin toplamı, tür kırılımı (yalnızca tutarı olan türler) ve
 * günün hareketleri (hareketten sonraki hesap bakiyesiyle). Tutarlar kuruştur.
 */
export interface CashDayExportRow {
  section: 'Hesap' | 'Toplam' | 'Tür' | 'Hareket'
  date: string
  account: string | null
  kind: string | null
  party: string | null
  description: string | null
  opening: number | null
  inflow: number | null
  outflow: number | null
  closing: number | null
}

export const CASH_DAY_COLUMNS: readonly ExportColumn<CashDayExportRow>[] = [
  { header: 'Bölüm', type: 'text', value: (r) => r.section, width: 10 },
  { header: 'Tarih', type: 'date', value: (r) => r.date },
  { header: 'Hesap', type: 'text', value: (r) => r.account, width: 26 },
  { header: 'Tür', type: 'text', value: (r) => r.kind, width: 20 },
  { header: 'Cari / karşı hesap', type: 'text', value: (r) => r.party, width: 30 },
  { header: 'Açıklama', type: 'text', value: (r) => r.description, width: 30 },
  { header: 'Gün başı', type: 'money', value: (r) => r.opening },
  { header: 'Giriş', type: 'money', value: (r) => r.inflow },
  { header: 'Çıkış', type: 'money', value: (r) => r.outflow },
  { header: 'Gün sonu / bakiye', type: 'money', value: (r) => r.closing }
]

const BLANK = { kind: null, party: null, description: null } as const

export function cashDayExportRows(report: CashDayReport): CashDayExportRow[] {
  const { date, totals } = report
  const rows: CashDayExportRow[] = report.accounts.map((a) => ({
    ...BLANK,
    section: 'Hesap',
    date,
    account: `${a.name}${a.isActive ? '' : ' (pasif)'}`,
    opening: a.opening,
    inflow: a.inflow,
    outflow: a.outflow,
    closing: a.closing
  }))
  rows.push({
    ...BLANK,
    section: 'Toplam',
    date,
    account: report.cashAccountId === null ? 'Tüm hesaplar' : null,
    opening: totals.opening,
    inflow: totals.inflow,
    outflow: totals.outflow,
    closing: totals.closing
  })
  for (const kind of CASH_DAY_KINDS) {
    const amount = totals.breakdown[kind]
    if (amount === 0) continue
    const incoming = CASH_DAY_IN_KINDS.includes(kind)
    rows.push({
      ...BLANK,
      section: 'Tür',
      date,
      account: null,
      kind: CASH_DAY_KIND_LABELS[kind],
      opening: null,
      inflow: incoming ? amount : null,
      outflow: incoming ? null : amount,
      closing: null
    })
  }
  for (const m of report.movements) {
    rows.push({
      section: 'Hareket',
      date,
      account: m.accountName,
      kind: CASH_DAY_KIND_LABELS[m.kind],
      party: m.partyName ?? m.counterpartAccountName,
      description: m.description,
      opening: null,
      inflow: m.type === 'IN' ? m.amount : null,
      outflow: m.type === 'OUT' ? m.amount : null,
      closing: m.runningBalance
    })
  }
  return rows
}
