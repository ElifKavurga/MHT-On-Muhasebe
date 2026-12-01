import type { IpcResult } from '@shared/types/ipc'
import type {
  ActivityKind,
  CriticalStock,
  CriticalStockItem,
  DashboardCharts,
  DashboardSummary,
  RecentActivity,
  UpcomingDue,
  UpcomingDues
} from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'

/**
 * Özet ekranı modeli. Tutarlar tam sayı kuruştur. KPI kartları `kpi-model.ts`'de, grafikler
 * `chart-model.ts`'de, kayda gitme `record-target.ts`'de.
 */

export const SUMMARY_ERROR_MESSAGE = 'Özet göstergeler yüklenemedi'
export const ACTIVITIES_ERROR_MESSAGE = 'Son işlemler yüklenemedi'
export const CHARTS_ERROR_MESSAGE = 'Grafikler yüklenemedi'

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

interface ListsApi {
  getUpcomingDues: () => Promise<IpcResult<UpcomingDues>>
  getCriticalStock: () => Promise<IpcResult<CriticalStock>>
}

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

export type DueTone = 'overdue' | 'soon'

/** Listede yalnızca geciken ve yaklaşan vadeler vardır: geçmişse gecikti, değilse yaklaşıyor. */
export function dueTone(daysLeft: number): DueTone {
  return daysLeft < 0 ? 'overdue' : 'soon'
}

/** Durum renge ek olarak yazıyla da verilir. */
export function dueLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft} gün gecikti`
  if (daysLeft === 0) return 'Bugün'
  return `${daysLeft} gün kaldı`
}

/** Satış faturası tahsil edilecek, alış faturası ödenecek tutardır. */
export const DUE_KIND_LABELS: Record<UpcomingDue['type'], string> = {
  SALES: 'Tahsil edilecek',
  PURCHASE: 'Ödenecek'
}

/** Vade bloğunun özet satırı: "2 geciken (12.000,00 ₺) · 7 gün içinde 3 (8.400,00 ₺)". */
export function duesSummaryText(d: UpcomingDues): string {
  const parts: string[] = []
  if (d.overdue.count > 0) parts.push(`${d.overdue.count} geciken (${formatTL(d.overdue.amount)})`)
  if (d.upcoming.count > 0)
    parts.push(`${d.soonDays} gün içinde ${d.upcoming.count} (${formatTL(d.upcoming.amount)})`)
  return parts.join(' · ')
}

/** Kritik stok satırının metni: "3 ADET · kritik seviye 5"; eksi stokta "stok eksiye düştü". */
export function criticalStockText(item: CriticalStockItem): string {
  const stock = `${item.stock} ${item.unit}`
  return item.stock < 0
    ? `${stock} · stok eksiye düştü`
    : `${stock} · kritik seviye ${item.criticalLevel}`
}

export const DUES_ERROR_MESSAGE = 'Yaklaşan vadeler yüklenemedi'
export const STOCK_ERROR_MESSAGE = 'Kritik stok yüklenemedi'

export function loadUpcomingDues(api: ListsApi): Promise<LoadState<UpcomingDues>> {
  return toState(() => api.getUpcomingDues(), DUES_ERROR_MESSAGE)
}

export function loadCriticalStock(api: ListsApi): Promise<LoadState<CriticalStock>> {
  return toState(() => api.getCriticalStock(), STOCK_ERROR_MESSAGE)
}
