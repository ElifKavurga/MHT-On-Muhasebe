import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { CashAccountRecord, CashAccountType } from '@shared/types/cash-account'
import type { IpcResult } from '@shared/types/ipc'
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  type StatusFilter
} from '../customers/customers-list-model'

export { PAGE_SIZE_OPTIONS, STATUS_FILTER_OPTIONS }
export type { StatusFilter }

export type TypeFilter = CashAccountType | 'all'

export interface CashAccountListFilters {
  search: string
  type: TypeFilter
  status: StatusFilter
  page: number
  pageSize: number
}

export const INITIAL_FILTERS: CashAccountListFilters = {
  search: '',
  type: 'all',
  status: 'active',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE
}

/** Listede ve süzgeçte kullanılan tür adları. */
export const TYPE_LABELS: Record<CashAccountType, string> = {
  CASH: 'Nakit kasa',
  BANK: 'Banka hesabı',
  POS: 'POS cihazı'
}

export const TYPE_FILTER_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'CASH', label: TYPE_LABELS.CASH },
  { value: 'BANK', label: TYPE_LABELS.BANK },
  { value: 'POS', label: TYPE_LABELS.POS }
]

export const TYPE_TAG_COLOR: Record<CashAccountType, string> = {
  CASH: 'default',
  BANK: 'blue',
  POS: 'cyan'
}

/** Arama, tür veya durum değişince sayfa 1'e döner; yalnızca sayfa/boyut değişiminde kalır. */
export function withFilterChange(
  current: CashAccountListFilters,
  patch: Partial<Pick<CashAccountListFilters, 'search' | 'type' | 'status'>>
): CashAccountListFilters {
  return { ...current, ...patch, page: 1 }
}

export function toListRequest(filters: CashAccountListFilters): IpcRequest<'cash-account:list'> {
  const search = filters.search.trim()
  return {
    ...(search ? { search } : {}),
    ...(filters.type !== 'all' ? { type: filters.type } : {}),
    isActive: filters.status === 'all' ? 'all' : filters.status === 'active',
    page: filters.page,
    pageSize: filters.pageSize
  }
}

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; items: CashAccountRecord[]; total: number }

/** Süzgeç varsayılandan farklı mı (boş durumda doğru mesajı seçmek için). */
export function hasActiveFilters(filters: CashAccountListFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.type !== INITIAL_FILTERS.type ||
    filters.status !== INITIAL_FILTERS.status
  )
}

interface ListApi {
  list: (
    request: IpcRequest<'cash-account:list'>
  ) => Promise<IpcResult<IpcResponse<'cash-account:list'>>>
}

export const LOAD_ERROR_MESSAGE = 'Hesaplar yüklenemedi'

/** IPC yanıtını ekran durumuna çevirir. Özel durum veya başarısız yanıt hata durumudur. */
export async function loadCashAccounts(
  api: ListApi,
  filters: CashAccountListFilters
): Promise<ListState> {
  try {
    const result = await api.list(toListRequest(filters))
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty', hasFilters: hasActiveFilters(filters) }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: LOAD_ERROR_MESSAGE }
  }
}

export const EMPTY_CELL = '—'

/** Banka adı ve IBAN'ı tek hücrede birleştirir; kasa hesabında ikisi de yoktur, tire verir. */
export function bankText(record: Pick<CashAccountRecord, 'bankName' | 'iban'>): string {
  const parts = [record.bankName, record.iban].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : EMPTY_CELL
}

export function orDash(value: string | null): string {
  return value && value !== '' ? value : EMPTY_CELL
}
