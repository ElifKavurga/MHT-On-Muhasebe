import type { CashAccountPeriod, PeriodReport } from '@shared/schemas/report'
import { formatDate } from '@shared/utils/date'
import type { ExportColumn } from './export-format'

/**
 * Dönem raporunun dışa aktarma satırları: rapor tek bir tablo olarak (bölüm, kalem, tutar, adet)
 * yazılır; Excel'de süzgeçle bölüm seçilebilir. Tutarlar kuruştur (yazıcı TL sayıya çevirir).
 */
export interface ReportLine {
  section: string
  item: string
  amount: number | null
  count: number | null
}

export const REPORT_LINE_COLUMNS: readonly ExportColumn<ReportLine>[] = [
  { header: 'Bölüm', type: 'text', value: (r) => r.section, width: 24 },
  { header: 'Kalem', type: 'text', value: (r) => r.item, width: 36 },
  { header: 'Tutar', type: 'money', value: (r) => r.amount },
  { header: 'Adet', type: 'number', value: (r) => r.count }
]

const ACCOUNT_TYPE_LABELS: Record<CashAccountPeriod['type'], string> = {
  CASH: 'Kasa',
  BANK: 'Banka',
  POS: 'POS'
}

const line = (
  section: string,
  item: string,
  amount: number | null,
  count: number | null = null
) => ({
  section,
  item,
  amount,
  count
})

/** Gelir−gider farkı ve KDV durumunun yazıyla karşılığı (renk yerine metin). */
export function profitText(cents: number): string {
  if (cents > 0) return 'Gelir−gider farkı (kâr yönünde)'
  return cents < 0 ? 'Gelir−gider farkı (zarar yönünde)' : 'Gelir−gider farkı (başa baş)'
}

export function vatText(cents: number): string {
  if (cents > 0) return 'Ödenecek KDV'
  return cents < 0 ? 'Devreden KDV' : 'KDV farkı yok'
}

export function periodReportLines(r: PeriodReport): ReportLine[] {
  const lines: ReportLine[] = [
    line('Dönem', `${formatDate(r.startDate)} – ${formatDate(r.endDate)}`, null),
    line('Gelir', 'Satış (KDV hariç)', r.income.net, r.income.invoiceCount),
    line('Gelir', 'Hesaplanan KDV', r.income.vat),
    line('Gelir', 'Satış (KDV dahil)', r.income.gross),
    line('Gider', 'Alış (KDV hariç)', r.expense.net, r.expense.invoiceCount),
    line('Gider', 'İndirilecek KDV', r.expense.vat),
    line('Gider', 'Alış (KDV dahil)', r.expense.gross),
    line('Fatura dışı', 'Gelir', r.other.income, r.other.incomeCount),
    line('Fatura dışı', 'Gider', r.other.expense, r.other.expenseCount),
    line('Brüt kâr', 'Satış, maliyeti kayıtlı (KDV hariç)', r.grossProfit.salesNet),
    line('Brüt kâr', 'Satılan mal maliyeti', r.grossProfit.cost),
    line('Brüt kâr', 'Brüt kâr', r.grossProfit.profit),
    line('Brüt kâr', 'Maliyeti kayıtlı olmayan satış (kâra girmez)', r.grossProfit.unknownNet),
    line('Fark', profitText(r.profit), r.profit),
    line('KDV', 'Hesaplanan', r.vat.collected),
    line('KDV', 'İndirilecek', r.vat.paid),
    line('KDV', vatText(r.vat.net), r.vat.net),
    line('Nakit (toplam)', 'Dönem başı', r.cash.opening),
    line('Nakit (toplam)', 'Dönem içi açılış bakiyesi', r.cash.openingEntries),
    line('Nakit (toplam)', 'Giriş', r.cash.inflow),
    line('Nakit (toplam)', 'Çıkış', r.cash.outflow),
    line('Nakit (toplam)', 'Dönem sonu', r.cash.closing)
  ]
  for (const a of r.cash.accounts) {
    const section = `${ACCOUNT_TYPE_LABELS[a.type]}: ${a.name}${a.isActive ? '' : ' (pasif)'}`
    lines.push(
      line(section, 'Dönem başı', a.opening),
      line(section, 'Dönem içi açılış bakiyesi', a.openingEntries),
      line(section, 'Giriş', a.inflow),
      line(section, 'Çıkış', a.outflow),
      line(section, 'Virman giriş', a.transferIn),
      line(section, 'Virman çıkış', a.transferOut),
      line(section, 'Dönem sonu', a.closing)
    )
  }
  return lines
}
