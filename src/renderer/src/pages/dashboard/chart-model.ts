import type {
  InvoiceChartStatus,
  InvoiceStatusCount,
  MonthlyTotals
} from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'

/**
 * Ana sayfa grafiklerinin görünüm modeli. Tutarlar tam sayı kuruştur. Grafikler düzdür; seri renkleri
 * logo mavisi ve laciverttir (yeşil/turuncu/kırmızı durum için ayrıldığından seri ayırmada kullanılmaz).
 */

export const MONTH_NAMES = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık'
] as const

const MONTH_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara'
] as const

function splitMonth(month: string): { year: string; index: number } {
  const [year = '', m = ''] = month.split('-')
  return { year, index: Number(m) - 1 }
}

/**
 * Eksen etiketi: "2026-11" -> "Kas". Dar kartta sığsın diye yıl yazılmaz; yıl kart başlığındaki
 * aralıkta ve çubuğun ipucunda görünür.
 */
export function monthShortLabel(month: string): string {
  return MONTH_SHORT[splitMonth(month).index] ?? month
}

/** "2026-11" -> "Kasım 2026". */
export function monthFullLabel(month: string): string {
  const { year, index } = splitMonth(month)
  return `${MONTH_NAMES[index] ?? month} ${year}`
}

export interface ChartSeries {
  label: string
  /** Her kategori için kuruş cinsinden değer. */
  values: readonly number[]
  tone: 'primary' | 'navy'
}

export interface ChartDefinition {
  title: string
  /** Eksendeki kısa etiket (ör. "Kas"). */
  categories: readonly string[]
  /** İpucu ve ekran okuyucu için tam etiket (ör. "Kasım 2026"). */
  categoryTitles: readonly string[]
  series: readonly ChartSeries[]
}

export function salesChart(months: readonly MonthlyTotals[]): ChartDefinition {
  return {
    title: 'Aylık satış',
    categories: months.map((m) => monthShortLabel(m.month)),
    categoryTitles: months.map((m) => monthFullLabel(m.month)),
    series: [{ label: 'Satış (KDV hariç)', values: months.map((m) => m.sales), tone: 'primary' }]
  }
}

export function cashflowChart(months: readonly MonthlyTotals[]): ChartDefinition {
  return {
    title: 'Nakit akışı',
    categories: months.map((m) => monthShortLabel(m.month)),
    categoryTitles: months.map((m) => monthFullLabel(m.month)),
    series: [
      { label: 'Giriş', values: months.map((m) => m.cashIn), tone: 'primary' },
      { label: 'Çıkış', values: months.map((m) => m.cashOut), tone: 'navy' }
    ]
  }
}

/** Tüm değerler sıfırsa grafik yerine boş durum gösterilir. */
export function isChartEmpty(chart: ChartDefinition): boolean {
  return chart.series.every((s) => s.values.every((v) => v === 0))
}

/** Grafikteki tüm serilerin en büyük değeri. */
export function chartMax(chart: ChartDefinition): number {
  return Math.max(0, ...chart.series.flatMap((s) => s.values))
}

/**
 * Eksen tavanı: en büyük değeri karşılayan yuvarlak tutar (1, 2, 2,5, 5 × 10ⁿ TL). Kuruş döner.
 * Sıfır için 0.
 */
export function axisMax(maxCents: number): number {
  if (maxCents <= 0) return 0
  const lira = Math.ceil(maxCents / 100)
  const magnitude = 10 ** Math.floor(Math.log10(lira))
  for (const factor of [1, 2, 2.5, 5, 10]) {
    if (factor * magnitude >= lira) return factor * magnitude * 100
  }
  return 10 * magnitude * 100
}

/** Eksen etiketi: kuruşsuz TL, "40.000 ₺". */
export function axisLabel(cents: number): string {
  return formatTL(cents - (cents % 100)).replace(/,\d{2} /, ' ')
}

/**
 * Çubuk yüksekliği yüzdesi (0–100). Tavan eksen tavanıdır; sıfır ve negatifler 0 kalır (çubuk çizilmez),
 * çok küçük artı değerler görünür kalsın diye en az 1.
 */
export function barPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0
  return Math.min(100, Math.max(1, Math.round((value * 100) / max)))
}

/** Ekran okuyucular için grafiğin metin özeti. */
export function chartSummary(chart: ChartDefinition): string {
  return chart.series
    .map(
      (s) =>
        `${s.label}: ` +
        chart.categoryTitles.map((c, i) => `${c} ${formatTL(s.values[i] ?? 0)}`).join(', ')
    )
    .join('. ')
}

/** Çubuğun ipucu: "Kasım 2026 · Giriş: 12.000,00 ₺". */
export function barTitle(chart: ChartDefinition, series: ChartSeries, index: number): string {
  return `${chart.categoryTitles[index] ?? ''} · ${series.label}: ${formatTL(series.values[index] ?? 0)}`
}

export const INVOICE_STATUS_LABELS: Record<InvoiceChartStatus, string> = {
  PAID: 'Ödendi',
  PARTIAL: 'Kısmi ödendi',
  UNPAID: 'Ödenmedi',
  DRAFT: 'Taslak',
  CANCELLED: 'İptal'
}

/** Durum etiketi rengi (Ant Design Tag); renk her zaman metin ve ikonla birlikte kullanılır. */
export const INVOICE_STATUS_TAG: Record<InvoiceChartStatus, string> = {
  PAID: 'success',
  PARTIAL: 'warning',
  UNPAID: 'processing',
  DRAFT: 'default',
  CANCELLED: 'default'
}

export interface InvoiceStatusRow extends InvoiceStatusCount {
  label: string
  /** Fatura adedinin toplam adet içindeki payı (0–100). */
  percent: number
  /** "3 fatura · 12.000,00 ₺" */
  text: string
}

export function invoiceStatusRows(counts: readonly InvoiceStatusCount[]): InvoiceStatusRow[] {
  const total = counts.reduce((sum, c) => sum + c.count, 0)
  return counts.map((c) => ({
    ...c,
    label: INVOICE_STATUS_LABELS[c.status],
    percent: total === 0 ? 0 : Math.round((c.count * 100) / total),
    text: `${c.count} fatura · ${formatTL(c.amount)}`
  }))
}
