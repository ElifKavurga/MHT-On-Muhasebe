import type { DashboardSummary, PeriodSales } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'

/**
 * Ana sayfa KPI kartlarının görünüm modeli (FR-42). Saf fonksiyonlar; tutarlar tam sayı kuruştur.
 * Çubuklar düzdür. Ciro değişimi bir durum (iyi/kötü) değil, karşılaştırma olduğu için yeşil/kırmızı
 * kullanılmaz; yön ok ikonu ve metinle gösterilir.
 */

const MONTH_NAMES = [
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

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Aralık tek bir takvim ayıysa ay ve yıl (1–12), değilse null. */
function singleMonth(startDate: string, endDate: string): { year: number; month: number } | null {
  const [sy, sm, sd] = startDate.split('-').map(Number)
  const [ey, em, ed] = endDate.split('-').map(Number)
  if (!sy || !sm || !ey || !em || !ed || sd !== 1 || sy !== ey || sm !== em) return null
  return ed === lastDayOfMonth(ey, em) ? { year: sy, month: sm } : null
}

/** Dönem başlığı: tam ay için "Aralık 2026", diğer aralıklar için "01.12.2026 – 15.12.2026". */
export function periodLabel({
  startDate,
  endDate
}: Pick<PeriodSales, 'startDate' | 'endDate'>): string {
  const month = singleMonth(startDate, endDate)
  if (month) return `${MONTH_NAMES[month.month - 1] ?? ''} ${month.year}`
  return `${formatDate(startDate)} – ${formatDate(endDate)}`
}

export type TrendDirection = 'up' | 'down' | 'same' | 'none'

export interface SalesTrend {
  direction: TrendDirection
  /** Çubuk doluluğu (0–100): bu dönem cirosunun önceki döneme oranı; önceki dönemi aşınca 100. */
  percent: number
  /** Ör. "Geçen aya göre %12 artış". */
  text: string
}

/** Karşılaştırmanın neyle yapıldığını söyleyen ifadeler. */
function comparisonPhrases(
  period: PeriodSales,
  previous: PeriodSales
): { vs: string; same: string } {
  if (singleMonth(period.startDate, period.endDate)) {
    if (singleMonth(previous.startDate, previous.endDate)) {
      return { vs: 'Geçen aya göre', same: 'Geçen ayla aynı' }
    }
    if (previous.startDate.endsWith('-01')) {
      // Ay başından bugüne: geçen ayın aynı günleri (ör. 1–15 Kasım).
      return { vs: 'Geçen ayın aynı günlerine göre', same: 'Geçen ayın aynı günleriyle aynı' }
    }
  }
  return { vs: 'Önceki döneme göre', same: 'Önceki dönemle aynı' }
}

/** Dönem cirosunu (KDV hariç) önceki dönemle karşılaştırır. */
export function salesTrend(period: PeriodSales, previous: PeriodSales): SalesTrend {
  const cur = period.netSales
  const prev = previous.netSales
  if (prev === 0) {
    return cur === 0
      ? { direction: 'none', percent: 0, text: 'Bu dönemde ve önceki dönemde satış yok' }
      : { direction: 'up', percent: 100, text: 'Önceki dönemde satış yoktu' }
  }
  const { vs, same } = comparisonPhrases(period, previous)
  const percent = Math.min(100, Math.round((cur * 100) / prev))
  const change = Math.round(((cur - prev) * 100) / prev)
  if (change === 0) return { direction: 'same', percent, text: same }
  return change > 0
    ? { direction: 'up', percent, text: `${vs} %${change} artış` }
    : { direction: 'down', percent, text: `${vs} %${-change} düşüş` }
}

/** `part`'ın `part + other` içindeki yüzdesi (0–100); ikisi de sıfırsa 0. Negatifler 0 sayılır. */
export function sharePercent(part: number, other: number): number {
  const a = Math.max(0, part)
  const total = a + Math.max(0, other)
  return total === 0 ? 0 : Math.round((a * 100) / total)
}

export type CashKey = 'cash' | 'bank' | 'pos'

export interface CashSegment {
  key: CashKey
  label: string
  cents: number
  /** Artı bakiyeler toplamı içindeki pay (0–100); eksi bakiyeli tür çubukta yer almaz. */
  percent: number
}

const CASH_LABELS: Record<CashKey, string> = { cash: 'Kasa', bank: 'Banka', pos: 'POS' }

/**
 * Kasa/banka mevcudunun hesap türüne dağılımı. Bakiyesi sıfır olan tür gösterilmez; eksi bakiye
 * metinde görünür ama çubukta yer kaplamaz.
 */
export function cashSegments(byType: DashboardSummary['cashByType']): CashSegment[] {
  const keys: CashKey[] = ['cash', 'bank', 'pos']
  const positive = keys.reduce((sum, k) => sum + Math.max(0, byType[k]), 0)
  return keys
    .filter((k) => byType[k] !== 0)
    .map((k) => ({
      key: k,
      label: CASH_LABELS[k],
      cents: byType[k],
      percent: positive === 0 ? 0 : Math.round((Math.max(0, byType[k]) * 100) / positive)
    }))
}

export interface KpiCardModel {
  key: 'sales' | 'cash' | 'receivable' | 'payable'
  label: string
  value: string
  /** Kartın altındaki açıklama; veri yoksa ne olduğunu söyler. */
  hint: string
}

/** Kartların başlık, tutar ve açıklama metinleri. */
export function kpiCards(s: DashboardSummary): KpiCardModel[] {
  const p = s.period
  const openTotal = s.totalReceivable + s.totalPayable
  return [
    {
      key: 'sales',
      label: `Dönem cirosu · ${periodLabel(p)}`,
      value: formatTL(p.netSales),
      hint:
        p.invoiceCount === 0
          ? 'Bu dönemde onaylı satış faturası yok'
          : `KDV hariç · KDV dahil ${formatTL(p.grossSales)} · ${p.invoiceCount} fatura`
    },
    {
      key: 'cash',
      label: 'Kasa/banka mevcudu',
      value: formatTL(s.cashAssets),
      hint:
        cashSegments(s.cashByType).length === 0
          ? 'Hesaplarda bakiye yok'
          : 'Kasa, banka ve POS hesaplarının toplamı'
    },
    {
      key: 'receivable',
      label: 'Toplam alacak',
      value: formatTL(s.totalReceivable),
      hint: openTotal === 0 ? 'Açık cari bakiyesi yok' : 'Carilerden alınacak net tutar'
    },
    {
      key: 'payable',
      label: 'Toplam borç',
      value: formatTL(s.totalPayable),
      hint: openTotal === 0 ? 'Açık cari bakiyesi yok' : 'Carilere ödenecek net tutar'
    }
  ]
}

/** Alacak/borç çubuğunun metni: "Açık cari bakiyedeki payı %70". */
export function openShareText(percent: number): string {
  return `Açık cari bakiyedeki payı %${percent}`
}
