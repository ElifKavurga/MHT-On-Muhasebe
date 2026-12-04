import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { COMMON_UNITS, type ProductRecord } from '@shared/types/product'
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  type StatusFilter
} from '../customers/customers-list-model'

export { PAGE_SIZE_OPTIONS, STATUS_FILTER_OPTIONS }
export type { StatusFilter }

/** 'all' tüm birimler, aksi halde birim adı. */
export type UnitFilter = string

export interface ProductListFilters {
  search: string
  unit: UnitFilter
  status: StatusFilter
  page: number
  pageSize: number
}

export const INITIAL_FILTERS: ProductListFilters = {
  search: '',
  unit: 'all',
  status: 'active',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE
}

/** Birim süzgeci seçenekleri; birim serbest metindir, sık kullanılanlar burada listelenir. */
export const UNIT_FILTER_OPTIONS: readonly { value: UnitFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  ...COMMON_UNITS.map((u) => ({ value: u, label: u }))
]

/** Arama, birim veya durum değişince sayfa 1'e döner. */
export function withFilterChange(
  current: ProductListFilters,
  patch: Partial<Pick<ProductListFilters, 'search' | 'unit' | 'status'>>
): ProductListFilters {
  return { ...current, ...patch, page: 1 }
}

export function toListRequest(filters: ProductListFilters): IpcRequest<'product:list'> {
  const search = filters.search.trim()
  return {
    ...(search ? { search } : {}),
    ...(filters.unit !== 'all' ? { unit: filters.unit } : {}),
    isActive: filters.status === 'all' ? 'all' : filters.status === 'active',
    page: filters.page,
    pageSize: filters.pageSize
  }
}

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; items: ProductRecord[]; total: number }

/** Süzgeç varsayılandan farklı mı (boş durumda doğru mesajı seçmek için). */
export function hasActiveFilters(filters: ProductListFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.unit !== INITIAL_FILTERS.unit ||
    filters.status !== INITIAL_FILTERS.status
  )
}

interface ListApi {
  list: (request: IpcRequest<'product:list'>) => Promise<IpcResult<IpcResponse<'product:list'>>>
}

export const LOAD_ERROR_MESSAGE = 'Ürünler yüklenemedi'

/** IPC yanıtını ekran durumuna çevirir. Özel durum veya başarısız yanıt hata durumudur. */
export async function loadProducts(api: ListApi, filters: ProductListFilters): Promise<ListState> {
  try {
    const result = await api.list(toListRequest(filters))
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty', hasFilters: hasActiveFilters(filters) }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: LOAD_ERROR_MESSAGE }
  }
}

export type StockLevel = 'ok' | 'low'

/** Stok, kritik seviyenin altındaysa `low`. Kritik seviye 0 ise uyarı yalnızca eksi stokta çıkar. */
export function stockLevel(
  record: Pick<ProductRecord, 'stockQuantity' | 'criticalStockLevel'>
): StockLevel {
  return record.stockQuantity < record.criticalStockLevel || record.stockQuantity < 0 ? 'low' : 'ok'
}

/** Sütuna sığacak kadar kısa; açıklaması ipucundadır. */
export const LOW_STOCK_TEXT = 'Kritik stok'

export function lowStockHint(criticalStockLevel: number): string {
  return `Kritik seviyenin altında (kritik seviye: ${String(criticalStockLevel)})`
}

export function vatText(rate: number): string {
  return `%${String(rate)}`
}

export const EMPTY_CELL = '—'

export function orDash(value: string | null): string {
  return value && value !== '' ? value : EMPTY_CELL
}
