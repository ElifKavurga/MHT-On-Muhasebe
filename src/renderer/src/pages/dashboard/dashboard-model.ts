import type { IpcResult } from '@shared/types/ipc'
import type {
  ActivityKind,
  DashboardCharts,
  DashboardSummary,
  RecentActivity
} from '@shared/schemas/dashboard'

/**
 * Özet ekranı modeli. Tutarlar tam sayı kuruştur. KPI kartları `kpi-model.ts`'de, grafikler
 * `chart-model.ts`'de; yaklaşan vadeler örnek veridir (S6-A1.4'te bağlanır).
 */

export const SUMMARY_ERROR_MESSAGE = 'Özet göstergeler yüklenemedi'
export const ACTIVITIES_ERROR_MESSAGE = 'Son işlemler yüklenemedi'
export const CHARTS_ERROR_MESSAGE = 'Grafikler yüklenemedi'

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

interface DashboardApi {
  getSummary: () => Promise<IpcResult<DashboardSummary>>
  getRecentActivities: () => Promise<IpcResult<{ items: RecentActivity[] }>>
  getCharts: () => Promise<IpcResult<DashboardCharts>>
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

export function loadCharts(api: DashboardApi): Promise<LoadState<DashboardCharts>> {
  return toState(() => api.getCharts(), CHARTS_ERROR_MESSAGE)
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
