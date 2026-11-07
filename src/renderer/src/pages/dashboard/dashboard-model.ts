import type { IpcResult } from '@shared/types/ipc'
import type { ActivityKind, DashboardSummary, RecentActivity } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'

/**
 * Özet ekranı modeli. Tutarlar tam sayı kuruştur. KPI ve son işlemler gerçek veridir;
 * grafikler ve yaklaşan vadeler örnek veridir (Sprint 6'da bağlanır).
 */

export const EMPTY_KPI_TEXT = '—'

/** KPI kartında gösterilecek tutar metni; tutar yoksa tire. */
export function kpiValueText(cents: number | null): string {
  return cents === null ? EMPTY_KPI_TEXT : formatTL(cents)
}

export interface ChartSeries {
  label: string
  /** Her kategori için kuruş cinsinden değer. */
  values: readonly number[]
  tone: 'primary' | 'positive' | 'negative'
}

export interface ChartDefinition {
  title: string
  categories: readonly string[]
  series: readonly ChartSeries[]
}

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz'] as const

export const SAMPLE_SALES_CHART: ChartDefinition = {
  title: 'Aylık satış',
  categories: MONTHS,
  series: [
    {
      label: 'Satış',
      values: [21_000_000, 25_500_000, 19_800_000, 28_400_000, 31_200_000, 32_980_000],
      tone: 'primary'
    }
  ]
}

export const SAMPLE_CASHFLOW_CHART: ChartDefinition = {
  title: 'Nakit akışı',
  categories: MONTHS,
  series: [
    {
      label: 'Giriş',
      values: [14_000_000, 17_200_000, 15_100_000, 19_600_000, 22_000_000, 24_300_000],
      tone: 'positive'
    },
    {
      label: 'Çıkış',
      values: [11_500_000, 13_900_000, 14_200_000, 15_800_000, 16_400_000, 18_100_000],
      tone: 'negative'
    }
  ]
}

/** Çubuk yüksekliği yüzdesi (0–100). En büyük değer %100 olur, sıfır ve negatifler 0 kalır. */
export function barPercent(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0
  return Math.min(100, Math.round((value * 100) / max))
}

/** Grafikteki tüm serilerin en büyük değeri. */
export function chartMax(chart: ChartDefinition): number {
  return Math.max(0, ...chart.series.flatMap((s) => s.values))
}

/** Ekran okuyucular için grafiğin metin özeti. */
export function chartSummary(chart: ChartDefinition): string {
  return chart.series
    .map(
      (s) =>
        `${s.label}: ` +
        chart.categories.map((c, i) => `${c} ${formatTL(s.values[i] ?? 0)}`).join(', ')
    )
    .join('. ')
}

export const SUMMARY_ERROR_MESSAGE = 'Özet göstergeler yüklenemedi'
export const ACTIVITIES_ERROR_MESSAGE = 'Son işlemler yüklenemedi'

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

interface DashboardApi {
  getSummary: () => Promise<IpcResult<DashboardSummary>>
  getRecentActivities: () => Promise<IpcResult<{ items: RecentActivity[] }>>
}

/** IPC yanıtını ekran durumuna çevirir; özel durum veya başarısız yanıt hata durumudur. */
async function toState<T>(
  call: () => Promise<IpcResult<T>>,
  fallback: string
): Promise<LoadState<T>> {
  try {
    const result = await call()
    return result.ok
      ? { status: 'ready', data: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: fallback }
  }
}

export function loadSummary(api: DashboardApi): Promise<LoadState<DashboardSummary>> {
  return toState(() => api.getSummary(), SUMMARY_ERROR_MESSAGE)
}

export function loadRecentActivities(api: DashboardApi): Promise<LoadState<RecentActivity[]>> {
  return toState(async () => {
    const result = await api.getRecentActivities()
    return result.ok ? { ok: true as const, data: result.data.items } : result
  }, ACTIVITIES_ERROR_MESSAGE)
}

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  SALES_INVOICE: 'Satış faturası',
  PURCHASE_INVOICE: 'Alış faturası',
  COLLECTION: 'Tahsilat',
  PAYMENT: 'Ödeme'
}

/** Yön ayrımı için nötr tonlar; yeşil/turuncu/kırmızı yalnızca durum içindir. */
export const ACTIVITY_TAG_COLOR: Record<ActivityKind, string> = {
  SALES_INVOICE: 'blue',
  COLLECTION: 'geekblue',
  PURCHASE_INVOICE: 'default',
  PAYMENT: 'default'
}

export type DueTone = 'overdue' | 'soon' | 'later'

export interface UpcomingDue {
  id: string
  party: string
  kind: string
  dueDate: string
  /** Bugüne göre gün farkı; negatif gecikmiş demektir. */
  daysLeft: number
  cents: number
}

export const SAMPLE_UPCOMING_DUES: readonly UpcomingDue[] = [
  {
    id: 'd1',
    party: 'Örnek Ticaret',
    kind: 'Çek',
    dueDate: '12.11.2026',
    daysLeft: -2,
    cents: 1_250_000
  },
  {
    id: 'd2',
    party: 'Deneme Market',
    kind: 'Senet',
    dueDate: '17.11.2026',
    daysLeft: 3,
    cents: 840_000
  },
  {
    id: 'd3',
    party: 'Sample Tedarik',
    kind: 'Fatura',
    dueDate: '30.11.2026',
    daysLeft: 16,
    cents: 2_310_000
  }
]

export const DUE_SOON_DAYS = 7

export function dueTone(daysLeft: number): DueTone {
  if (daysLeft < 0) return 'overdue'
  return daysLeft <= DUE_SOON_DAYS ? 'soon' : 'later'
}

/** Durum renge ek olarak yazıyla da verilir. */
export function dueLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft} gün gecikti`
  if (daysLeft === 0) return 'Bugün'
  return `${daysLeft} gün kaldı`
}
