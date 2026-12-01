import {
  AGING_BUCKETS,
  type AgingBucket,
  type AgingReport,
  type AgingRow,
  type AgingSide,
  type AgingSideReport
} from '@shared/schemas/aging'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'

/** Yaşlandırma sekmesinin görünüm modeli (FR-44). Tutarlar tam sayı kuruştur. */

export const AGING_BUCKET_LABELS: Record<AgingBucket, string> = {
  current: 'Vadesi gelmemiş',
  d1_30: '1–30 gün',
  d31_60: '31–60 gün',
  d61_90: '61–90 gün',
  d90plus: '90+ gün'
}

export const AGING_SIDE_OPTIONS: readonly { value: AgingSide; label: string }[] = [
  { value: 'receivable', label: 'Alacaklar' },
  { value: 'payable', label: 'Borçlar' }
]

export const AGING_LOAD_ERROR = 'Yaşlandırma raporu yüklenemedi'

export type AgingState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; report: AgingReport }

interface AgingApi {
  getAging: (request: { asOfDate: string }) => Promise<IpcResult<AgingReport>>
}

export async function loadAging(api: AgingApi, asOfDate: string): Promise<AgingState> {
  try {
    const result = await api.getAging({ asOfDate })
    return result.ok
      ? { status: 'ready', report: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: AGING_LOAD_ERROR }
  }
}

/** Tablo satırı: cariler ve en altta toplam. */
export interface AgingTableRow {
  key: string
  accountPartyId: number | null
  name: string
  buckets: Record<AgingBucket, number>
  advance: number
  total: number
  maxDaysOverdue: number | null
  isTotal: boolean
}

export function agingTableRows(side: AgingSideReport): AgingTableRow[] {
  const rows: AgingTableRow[] = side.rows.map((r: AgingRow) => ({
    key: String(r.accountPartyId),
    accountPartyId: r.accountPartyId,
    name: `${r.code ? `${r.code} · ` : ''}${r.name}${r.isActive ? '' : ' (pasif)'}`,
    buckets: r.buckets,
    advance: r.advance,
    total: r.total,
    maxDaysOverdue: r.maxDaysOverdue,
    isTotal: false
  }))
  if (rows.length > 0) {
    const { advance, total, ...buckets } = side.totals
    rows.push({
      key: 'total',
      accountPartyId: null,
      name: 'Toplam',
      buckets,
      advance,
      total,
      maxDaysOverdue: null,
      isTotal: true
    })
  }
  return rows
}

/** Vadesi geçmiş tutar (1 gün ve üzeri dilimler). */
export function overdueAmount(buckets: Record<AgingBucket, number>): number {
  return AGING_BUCKETS.filter((b) => b !== 'current').reduce((sum, b) => sum + buckets[b], 0)
}

export type OverdueTone = 'overdue' | 'onTime' | 'none'

/** Gecikme durumu renk + metin için: gecikmiş, vadesinde, açık fatura yok. */
export function overdueStatus(maxDaysOverdue: number | null): { tone: OverdueTone; text: string } {
  if (maxDaysOverdue === null) return { tone: 'none', text: 'Açık fatura yok' }
  if (maxDaysOverdue > 0) return { tone: 'overdue', text: `${String(maxDaysOverdue)} gün gecikti` }
  return { tone: 'onTime', text: 'Vadesinde' }
}

/** Sekme üstündeki özet: "Toplam alacak 12.000,00 ₺ · vadesi geçmiş 4.500,00 ₺ (3 cari)". */
export function agingSummaryText(side: AgingSide, report: AgingSideReport): string {
  const label = side === 'receivable' ? 'Toplam alacak' : 'Toplam borç'
  const overdue = overdueAmount(report.totals)
  const lateParties = report.rows.filter((r) => (r.maxDaysOverdue ?? 0) > 0).length
  const parts = [`${label} ${formatTL(report.totals.total)}`]
  parts.push(
    overdue > 0
      ? `vadesi geçmiş ${formatTL(overdue)} (${String(lateParties)} cari)`
      : 'vadesi geçmiş yok'
  )
  if (report.totals.advance > 0) parts.push(`avans ${formatTL(report.totals.advance)}`)
  return parts.join(' · ')
}

/** Sekme ve yaşlandırma seçimi uygulama açıkken bellekte tutulur (dönem seçimi gibi). */
export interface AgingSelection {
  side: AgingSide
  /** null: bugün. */
  asOfDate: string | null
}

let rememberedAging: AgingSelection = { side: 'receivable', asOfDate: null }

export function getRememberedAging(): AgingSelection {
  return rememberedAging
}

export function rememberAging(selection: AgingSelection): void {
  rememberedAging = selection
}
