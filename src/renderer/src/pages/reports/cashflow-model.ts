import type { CashProjection, ProjectionDay, ProjectionItem } from '@shared/schemas/cashflow'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { axisLabel, axisMax } from '../dashboard/chart-model'

/**
 * Nakit akışı sekmesinin görünüm modeli (FR-46). Tutarlar tam sayı kuruştur. Projeksiyon karar
 * desteğidir: açık faturaların kalan tutarları vade günlerine yazılır.
 */

export const CASHFLOW_LOAD_ERROR = 'Nakit akışı yüklenemedi'

export type CashflowState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; projection: CashProjection }

interface CashflowApi {
  getProjection: () => Promise<IpcResult<CashProjection>>
}

export async function loadProjection(api: CashflowApi): Promise<CashflowState> {
  try {
    const result = await api.getProjection()
    return result.ok
      ? { status: 'ready', projection: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: CASHFLOW_LOAD_ERROR }
  }
}

/** Mevcut sıfır, planlı kalem ve gecikmiş fatura yoksa gösterilecek bir şey yoktur. */
export function isProjectionEmpty(p: CashProjection): boolean {
  return (
    p.opening === 0 &&
    p.days.every((d) => d.items.length === 0) &&
    p.overdue.receivableCount === 0 &&
    p.overdue.payableCount === 0
  )
}

const countItems = (p: CashProjection, type: ProjectionItem['type']): number =>
  p.days.reduce((n, d) => n + d.items.filter((x) => x.type === type).length, 0)

export interface CashflowKpi {
  key: 'opening' | 'inflow' | 'outflow' | 'closing'
  label: string
  value: string
  hint: string
  /** Son gün bakiyesi eksiyse durum olarak gösterilir. */
  negative: boolean
}

export function cashflowKpis(p: CashProjection): CashflowKpi[] {
  const inflowCount = countItems(p, 'SALES')
  const outflowCount = countItems(p, 'PURCHASE')
  return [
    {
      key: 'opening',
      label: 'Bugünkü mevcut',
      value: formatTL(p.opening),
      hint: 'Kasa, banka ve POS hesapları',
      negative: p.opening < 0
    },
    {
      key: 'inflow',
      label: 'Planlı tahsilat',
      value: formatTL(p.totals.inflow),
      hint: inflowCount > 0 ? `${String(inflowCount)} fatura, 30 gün içinde` : 'Vadesi gelen yok',
      negative: false
    },
    {
      key: 'outflow',
      label: 'Planlı ödeme',
      value: formatTL(p.totals.outflow),
      hint: outflowCount > 0 ? `${String(outflowCount)} fatura, 30 gün içinde` : 'Vadesi gelen yok',
      negative: false
    },
    {
      key: 'closing',
      label: 'Tahmini bakiye',
      value: formatTL(p.totals.closing),
      hint: `${formatDate(p.endDate)} gün sonu`,
      negative: p.totals.closing < 0
    }
  ]
}

/** Bakiye eksiye düşüyorsa uyarı metni; düşmüyorsa null. */
export function negativeWarning(p: CashProjection): { title: string; description: string } | null {
  if (p.firstNegativeDate === null) return null
  const title =
    p.firstNegativeDate !== p.startDate
      ? `Bakiye ${formatDate(p.firstNegativeDate)} tarihinde eksiye düşüyor`
      : p.opening < 0
        ? 'Kasa ve banka bakiyesi bugün eksi'
        : 'Bakiye bugün gün sonunda eksiye düşüyor'
  return {
    title,
    description: `En düşük nokta ${formatDate(p.lowest.date)}: ${formatTL(p.lowest.closing)}. Bu tarihlerden önce tahsilatları öne çekmeyi veya ödemeleri ertelemeyi değerlendirin.`
  }
}

/** Vadesi geçmiş açık faturalar (çizgiye katılmaz); yoksa null. */
export function overdueText(p: CashProjection): string | null {
  const o = p.overdue
  if (o.receivableCount === 0 && o.payableCount === 0) return null
  const parts: string[] = []
  if (o.receivableCount > 0) {
    parts.push(`tahsilat ${formatTL(o.receivable)} (${String(o.receivableCount)} fatura)`)
  }
  if (o.payableCount > 0) {
    parts.push(`ödeme ${formatTL(o.payable)} (${String(o.payableCount)} fatura)`)
  }
  return `Vadesi geçmiş ${parts.join(', ')}. Ne zaman gerçekleşeceği belli olmadığı için günlük bakiyeye katılmadı; gerçekleşirse ${formatDate(p.endDate)} bakiyesi ${formatTL(o.closingIfSettled)} olur.`
}

const WEEKDAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const

/** "2026-12-05" -> "Cmt" (takvim günü; saat dilimi yok). */
export function weekdayShort(date: string): string {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? ''
}

export const ITEM_TYPE_LABELS: Record<ProjectionItem['type'], string> = {
  SALES: 'Tahsilat',
  PURCHASE: 'Ödeme'
}

export type DayFilter = 'active' | 'all'

export const DAY_FILTER_OPTIONS: readonly { value: DayFilter; label: string }[] = [
  { value: 'active', label: 'Hareketli günler' },
  { value: 'all', label: 'Tüm günler' }
]

export interface CashflowDayRow extends ProjectionDay {
  key: string
  label: string
  isToday: boolean
}

/**
 * Tablo satırları. "Hareketli günler"de yalnızca planlı kalemi olan günler ve bakiyenin başladığı
 * bugün gösterilir; gün başı/sonu her satırda olduğundan aradaki günler bilgi kaybettirmez.
 */
export function dayRows(p: CashProjection, filter: DayFilter): CashflowDayRow[] {
  return p.days
    .filter((d) => filter === 'all' || d.items.length > 0 || d.date === p.startDate)
    .map((d) => ({
      ...d,
      key: d.date,
      label: `${formatDate(d.date)} ${weekdayShort(d.date)}${d.date === p.startDate ? ' (bugün)' : ''}`,
      isToday: d.date === p.startDate
    }))
}

let rememberedDayFilter: DayFilter = 'active'

export function getRememberedDayFilter(): DayFilter {
  return rememberedDayFilter
}

export function rememberDayFilter(filter: DayFilter): void {
  rememberedDayFilter = filter
}

export interface BalanceBar {
  date: string
  /** Eksenin altındaki/üstündeki yükseklik yüzdesi (kendi bölgesine göre, 0–100). */
  percent: number
  negative: boolean
  /** Eksen altı etiket: ayın günü; kalabalık olmasın diye her 5 günde bir ve ilk/son gün. */
  label: string
  title: string
}

export interface BalanceChartModel {
  /** Artı bölgenin tavanı ve eksi bölgenin tabanı (mutlak değer), kuruş. */
  top: number
  bottom: number
  /** Sıfır çizgisinin yukarıdan oranı (0–100). */
  zeroPercent: number
  topLabel: string
  bottomLabel: string | null
  bars: BalanceBar[]
  summary: string
}

const regionPercent = (value: number, max: number): number =>
  max <= 0 || value === 0
    ? 0
    : Math.min(100, Math.max(1, Math.round((Math.abs(value) * 100) / max)))

/**
 * Günlük gün sonu bakiyesi grafiği: artılar sıfır çizgisinin üstünde, eksiler altında. Her bölge kendi
 * yuvarlak tavanına göre ölçeklenir; bölgelerin yüksekliği tavanlarıyla orantılıdır (aynı ölçek).
 */
export function balanceChart(p: CashProjection): BalanceChartModel {
  const closings = p.days.map((d) => d.closing)
  const top = axisMax(Math.max(0, ...closings))
  const bottom = axisMax(Math.max(0, ...closings.map((c) => -c)))
  const span = top + bottom
  const last = p.days.length - 1
  return {
    top,
    bottom,
    zeroPercent: span === 0 ? 100 : Math.round((top * 100) / span),
    topLabel: axisLabel(top),
    bottomLabel: bottom > 0 ? `−${axisLabel(bottom)}` : null,
    bars: p.days.map((d, i) => ({
      date: d.date,
      percent: regionPercent(d.closing, d.closing < 0 ? bottom : top),
      negative: d.closing < 0,
      label: i === 0 || i === last || i % 5 === 0 ? String(Number(d.date.slice(8))) : '',
      title: `${formatDate(d.date)} · Gün sonu: ${formatTL(d.closing)}`
    })),
    summary: `Günlük tahmini bakiye, ${formatDate(p.startDate)}–${formatDate(p.endDate)}. Başlangıç ${formatTL(p.opening)}, en düşük ${formatTL(p.lowest.closing)} (${formatDate(p.lowest.date)}), son gün ${formatTL(p.totals.closing)}.`
  }
}
