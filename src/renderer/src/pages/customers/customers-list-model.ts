import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import type { AccountPartyRecord, AccountPartyType } from '@shared/types/account-party'

export type TypeFilter = AccountPartyType | 'all'
export type StatusFilter = 'active' | 'passive' | 'all'

export interface CustomerListFilters {
  search: string
  type: TypeFilter
  status: StatusFilter
  page: number
  pageSize: number
}

export const DEFAULT_PAGE_SIZE = 50
export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const

export const INITIAL_FILTERS: CustomerListFilters = {
  search: '',
  type: 'all',
  status: 'active',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE
}

export const TYPE_FILTER_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'CUSTOMER', label: 'Müşteri' },
  { value: 'SUPPLIER', label: 'Tedarikçi' },
  { value: 'BOTH', label: 'Müşteri ve tedarikçi' }
]

export const STATUS_FILTER_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'passive', label: 'Pasif' },
  { value: 'all', label: 'Tümü' }
]

/** Arama, tür veya durum değişince sayfa 1'e döner; yalnızca sayfa/boyut değişiminde kalır. */
export function withFilterChange(
  current: CustomerListFilters,
  patch: Partial<Pick<CustomerListFilters, 'search' | 'type' | 'status'>>
): CustomerListFilters {
  return { ...current, ...patch, page: 1 }
}

export function toListRequest(filters: CustomerListFilters): IpcRequest<'account-party:list'> {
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
  | { status: 'ready'; items: AccountPartyRecord[]; total: number }

/** Süzgeç varsayılandan farklı mı (boş durumda doğru mesajı seçmek için). */
export function hasActiveFilters(filters: CustomerListFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.type !== INITIAL_FILTERS.type ||
    filters.status !== INITIAL_FILTERS.status
  )
}

interface ListApi {
  list: (
    request: IpcRequest<'account-party:list'>
  ) => Promise<IpcResult<IpcResponse<'account-party:list'>>>
}

export const LOAD_ERROR_MESSAGE = 'Cariler yüklenemedi'

/** IPC yanıtını ekran durumuna çevirir. Özel durum veya başarısız yanıt hata durumudur. */
export async function loadCustomers(
  api: ListApi,
  filters: CustomerListFilters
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

export const TYPE_TAG_COLOR: Record<AccountPartyType, string> = {
  CUSTOMER: 'blue',
  SUPPLIER: 'cyan',
  BOTH: 'default'
}

/** Telefon ve e-postayı tek hücrede birleştirir; ikisi de yoksa tire. */
export function contactText(record: Pick<AccountPartyRecord, 'phone' | 'email'>): string {
  const parts = [record.phone, record.email].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : '—'
}
