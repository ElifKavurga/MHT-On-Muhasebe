import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import type { IpcResult } from '@shared/types/ipc'
import {
  INVOICE_STATUS_LABELS,
  INVOICE_TYPE_LABELS,
  type InvoiceStatus,
  type InvoiceType
} from '@shared/types/invoice'
import { formatTL } from '@shared/utils/currency'
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../customers/customers-list-model'

export { PAGE_SIZE_OPTIONS }

export type TypeFilter = 'all' | InvoiceType
export type StatusFilter = 'all' | InvoiceStatus

export interface InvoiceListFilters {
  search: string
  type: TypeFilter
  status: StatusFilter
  /** ISO `YYYY-AA-GG`; boşsa sınır yok. */
  dateFrom: string | null
  dateTo: string | null
  page: number
  pageSize: number
}

export const INITIAL_FILTERS: InvoiceListFilters = {
  search: '',
  type: 'all',
  status: 'all',
  dateFrom: null,
  dateTo: null,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE
}

export const TYPE_FILTER_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'SALES', label: 'Satış faturası' },
  { value: 'PURCHASE', label: 'Alış faturası' }
]

export const STATUS_FILTER_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'ISSUED', label: INVOICE_STATUS_LABELS.ISSUED },
  { value: 'DRAFT', label: INVOICE_STATUS_LABELS.DRAFT },
  { value: 'CANCELLED', label: INVOICE_STATUS_LABELS.CANCELLED }
]

/** Tür etiketi: yeşil/turuncu/kırmızı yalnızca durum içindir, tür mavi ve mor ile ayrılır. */
export const TYPE_TAG: Record<InvoiceType, { text: string; color: string }> = {
  SALES: { text: INVOICE_TYPE_LABELS.SALES, color: 'blue' },
  PURCHASE: { text: INVOICE_TYPE_LABELS.PURCHASE, color: 'purple' }
}

/** İade faturası ayrı etiketle gösterilir (Satış iadesi / Alış iadesi). */
export function typeTagOf(invoice: { type: InvoiceType; isReturn: boolean }): {
  text: string
  color: string
} {
  const base = TYPE_TAG[invoice.type]
  return invoice.isReturn ? { text: `${base.text} iadesi`, color: 'cyan' } : base
}

/** Durum etiketi her zaman renk + metin taşır. */
export const STATUS_TAG: Record<InvoiceStatus, { text: string; color: string }> = {
  ISSUED: { text: INVOICE_STATUS_LABELS.ISSUED, color: 'success' },
  DRAFT: { text: INVOICE_STATUS_LABELS.DRAFT, color: 'warning' },
  CANCELLED: { text: INVOICE_STATUS_LABELS.CANCELLED, color: 'error' }
}

export type FilterPatch = Partial<
  Pick<InvoiceListFilters, 'search' | 'type' | 'status' | 'dateFrom' | 'dateTo'>
>

/** Arama, tür, durum veya tarih değişince sayfa 1'e döner; yalnızca sayfa/boyut değişiminde kalır. */
export function withFilterChange(
  current: InvoiceListFilters,
  patch: FilterPatch
): InvoiceListFilters {
  return { ...current, ...patch, page: 1 }
}

export function toListRequest(filters: InvoiceListFilters): IpcRequest<'invoice:list'> {
  const search = filters.search.trim()
  return {
    ...(search ? { search } : {}),
    ...(filters.type !== 'all' ? { type: filters.type } : {}),
    ...(filters.status !== 'all' ? { status: filters.status } : {}),
    ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
    ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
    page: filters.page,
    pageSize: filters.pageSize
  }
}

/** Süzgeç varsayılandan farklı mı (boş durumda doğru mesajı seçmek için). */
export function hasActiveFilters(filters: InvoiceListFilters): boolean {
  return (
    filters.search.trim() !== '' ||
    filters.type !== INITIAL_FILTERS.type ||
    filters.status !== INITIAL_FILTERS.status ||
    filters.dateFrom !== null ||
    filters.dateTo !== null
  )
}

/** Tarih seçicinin `GG.AA.YYYY` metnini ISO tarihe çevirir; geçersiz veya boşsa `null`. */
export function displayDateToIso(text: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text.trim())
  if (!match) return null
  const [, day, month, year] = match
  const iso = `${year}-${month}-${day}`
  const date = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null
}

/** ISO tarihi `GG.AA.YYYY` olarak gösterir; biçim tanınmazsa olduğu gibi döner. */
export function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return match ? `${match[3] ?? ''}.${match[2] ?? ''}.${match[1] ?? ''}` : iso
}

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; items: InvoiceListItem[]; total: number }

interface ListApi {
  list: (request: IpcRequest<'invoice:list'>) => Promise<IpcResult<IpcResponse<'invoice:list'>>>
}

export const LOAD_ERROR_MESSAGE = 'Faturalar yüklenemedi'

/** IPC yanıtını ekran durumuna çevirir. Özel durum veya başarısız yanıt hata durumudur. */
export async function loadInvoices(api: ListApi, filters: InvoiceListFilters): Promise<ListState> {
  try {
    const result = await api.list(toListRequest(filters))
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty', hasFilters: hasActiveFilters(filters) }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: LOAD_ERROR_MESSAGE }
  }
}

export type InvoiceRowAction = 'detail' | 'edit' | 'print' | 'cancel'

/**
 * Satırda görünen eylemler: taslak düzenlenir veya iptal edilir; onaylı fatura görüntülenir veya
 * iptal edilir; iptal edilmiş fatura yalnızca görüntülenir. Her durumda yazdırılır (taslak ve iptal
 * çıktıda işaretlidir).
 */
export function rowActions(invoice: Pick<InvoiceListItem, 'status'>): InvoiceRowAction[] {
  switch (invoice.status) {
    case 'DRAFT':
      return ['edit', 'print', 'cancel']
    case 'ISSUED':
      return ['detail', 'print', 'cancel']
    case 'CANCELLED':
      return ['detail', 'print']
  }
}

export const REMAINING_NOT_APPLICABLE = '—'
export const REMAINING_HINT =
  'Carinin tahsilat/ödeme toplamı, en eski onaylı faturadan başlayarak dağıtılır'

/** Kalan tutar yalnızca onaylı faturada gösterilir; taslak ve iptalde tire. */
export function remainingText(
  invoice: Pick<InvoiceListItem, 'status' | 'remainingAmount'>
): string {
  return invoice.status === 'ISSUED' && invoice.remainingAmount !== null
    ? formatTL(invoice.remainingAmount)
    : REMAINING_NOT_APPLICABLE
}

/** Yalnızca iptal edilmemiş faturalar iptal edilebilir. */
export function canCancel(invoice: Pick<InvoiceListItem, 'status'>): boolean {
  return invoice.status !== 'CANCELLED'
}

/** Yalnızca taslak faturalar düzenlenebilir. */
export function canEditDraft(invoice: Pick<InvoiceListItem, 'status'>): boolean {
  return invoice.status === 'DRAFT'
}

export const EMPTY_NUMBER = 'Numarasız'

export function invoiceNumberText(invoice: Pick<InvoiceListItem, 'invoiceNumber'>): string {
  return invoice.invoiceNumber ?? EMPTY_NUMBER
}

export const CANCEL_FAILED_MESSAGE = 'Fatura iptal edilemedi. Tekrar deneyin.'

export function cancelSuccessMessage(invoice: Pick<InvoiceListItem, 'invoiceNumber'>): string {
  return `${invoiceNumberText(invoice)} numaralı fatura iptal edildi`
}

interface CancelApi {
  cancel: (
    request: IpcRequest<'invoice:cancel'>
  ) => Promise<IpcResult<IpcResponse<'invoice:cancel'>>>
}

export type CancelOutcome = { ok: true; notice: string } | { ok: false; message: string }

/** İptal çağrısını sonuç nesnesine çevirir; özel durum genel bir hata mesajına dönüşür. */
export async function cancelInvoice(
  api: CancelApi,
  invoice: Pick<InvoiceListItem, 'id' | 'invoiceNumber'>
): Promise<CancelOutcome> {
  try {
    const result = await api.cancel({ id: invoice.id })
    return result.ok
      ? { ok: true, notice: cancelSuccessMessage(invoice) }
      : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: CANCEL_FAILED_MESSAGE }
  }
}
