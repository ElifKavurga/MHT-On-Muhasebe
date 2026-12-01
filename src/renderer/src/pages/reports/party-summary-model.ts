import type {
  PartyStatusFilter,
  PartySummaryReport,
  PartySummaryRequest,
  PartySummaryRow
} from '@shared/schemas/party-summary'
import type { AccountPartyType } from '@shared/types/account-party'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'

/** Cari özeti sekmesinin görünüm modeli (FR-49). Tutarlar tam sayı kuruştur. */

export type PartyTypeFilter = AccountPartyType | 'ALL'

export const PARTY_TYPE_FILTER_OPTIONS: readonly { value: PartyTypeFilter; label: string }[] = [
  { value: 'ALL', label: 'Tüm cariler' },
  { value: 'CUSTOMER', label: 'Müşteriler' },
  { value: 'SUPPLIER', label: 'Tedarikçiler' },
  { value: 'BOTH', label: 'Müşteri ve tedarikçi' }
]

export const PARTY_STATUS_OPTIONS: readonly { value: PartyStatusFilter; label: string }[] = [
  { value: 'all', label: 'Aktif ve pasif' },
  { value: 'active', label: 'Yalnızca aktif' },
  { value: 'passive', label: 'Yalnızca pasif' }
]

export interface PartyFilters {
  type: PartyTypeFilter
  status: PartyStatusFilter
}

export const DEFAULT_PARTY_FILTERS: PartyFilters = { type: 'ALL', status: 'all' }

/** İstek: dönem + süzgeç; "tüm cariler" türü göndermez. */
export function partySummaryRequest(
  range: { startDate: string; endDate: string },
  filters: PartyFilters
): PartySummaryRequest {
  return {
    ...range,
    status: filters.status,
    ...(filters.type === 'ALL' ? {} : { type: filters.type })
  }
}

export const PARTY_SUMMARY_LOAD_ERROR = 'Cari özeti yüklenemedi'

export type PartySummaryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; report: PartySummaryReport }

interface PartySummaryApi {
  getPartySummary: (request: PartySummaryRequest) => Promise<IpcResult<PartySummaryReport>>
}

export async function loadPartySummary(
  api: PartySummaryApi,
  request: PartySummaryRequest
): Promise<PartySummaryState> {
  try {
    const result = await api.getPartySummary(request)
    return result.ok
      ? { status: 'ready', report: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: PARTY_SUMMARY_LOAD_ERROR }
  }
}

/** Bakiye yönü metinle: artı cari borçlu, eksi biz borçluyuz. */
export function balanceText(cents: number): string {
  if (cents > 0) return `${formatTL(cents)} (cari borçlu)`
  if (cents < 0) return `${formatTL(-cents)} (biz borçluyuz)`
  return formatTL(0)
}

export interface PartySummaryTableRow extends Omit<PartySummaryRow, 'code' | 'type'> {
  key: string
  accountPartyId: number
  label: string
  isTotal: boolean
}

export function partySummaryRows(report: PartySummaryReport): PartySummaryTableRow[] {
  const rows: PartySummaryTableRow[] = report.rows.map((r) => ({
    ...r,
    key: String(r.accountPartyId),
    label: `${r.code ? `${r.code} · ` : ''}${r.name}${r.isActive ? '' : ' (pasif)'}`,
    isTotal: false
  }))
  if (rows.length > 0) {
    rows.push({
      ...report.totals,
      key: 'total',
      accountPartyId: 0,
      name: 'Toplam',
      label: 'Toplam',
      isActive: true,
      isTotal: true
    })
  }
  return rows
}

/** Başlık özeti: "12 cari · dönem sonu net 4.500,00 ₺ (cari borçlu)". */
export function partySummaryText(report: PartySummaryReport): string {
  return `${String(report.rows.length)} cari · dönem sonu net ${balanceText(report.totals.closing)}`
}

let rememberedFilters: PartyFilters = DEFAULT_PARTY_FILTERS

export function getRememberedPartyFilters(): PartyFilters {
  return rememberedFilters
}

export function rememberPartyFilters(filters: PartyFilters): void {
  rememberedFilters = filters
}
