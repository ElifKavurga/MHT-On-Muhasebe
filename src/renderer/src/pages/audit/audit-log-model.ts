import { entityTypeLabel } from '@shared/constants/audit-labels'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AuditLogFilter, AuditLogRecord } from '@shared/schemas/audit-log'
import { detailSummary } from '@shared/utils/audit-details'
import type { IpcResult } from '@shared/types/ipc'
import { actionLabel as actionLabelOf } from '@shared/constants/audit-labels'
import type { OpenedRecord, RecordTarget } from '../dashboard/record-target'

export const AUDIT_PAGE_SIZE_OPTIONS = [25, 50, 100] as const
export const AUDIT_DEFAULT_PAGE_SIZE = 50
export const ALL_ACTIONS = 'all'
export const AUDIT_LOAD_ERROR = 'Denetim kayıtları yüklenemedi'

export interface AuditLogFilters {
  search: string
  /** `'all'` ya da kayıtlarda geçen bir eylem kodu. */
  action: string
  /** `'all'` ya da kayıtlarda geçen bir varlık türü. */
  entityType: string
  /** Türkiye günü "YYYY-AA-GG"; null: sınır yok. */
  dateFrom: string | null
  dateTo: string | null
  page: number
  pageSize: number
}

export const INITIAL_AUDIT_FILTERS: AuditLogFilters = {
  search: '',
  action: ALL_ACTIONS,
  entityType: ALL_ACTIONS,
  dateFrom: null,
  dateTo: null,
  page: 1,
  pageSize: AUDIT_DEFAULT_PAGE_SIZE
}

export { ACTION_LABELS, actionLabel, entityTypeLabel } from '@shared/constants/audit-labels'

/** Arama, eylem veya sayfa boyutu değişince sayfa 1'e döner. */
export function withAuditFilterChange(
  current: AuditLogFilters,
  patch: Partial<
    Pick<AuditLogFilters, 'search' | 'action' | 'entityType' | 'dateFrom' | 'dateTo' | 'pageSize'>
  >
): AuditLogFilters {
  return { ...current, ...patch, page: 1 }
}

/** Ekrandaki süzgeçler (sayfa hariç); dışa aktarma da bunu gönderir. */
export function toAuditFilter(filters: AuditLogFilters): AuditLogFilter {
  const search = filters.search.trim()
  return {
    ...(search ? { search } : {}),
    ...(filters.action !== ALL_ACTIONS ? { action: filters.action } : {}),
    ...(filters.entityType !== ALL_ACTIONS ? { entityType: filters.entityType } : {}),
    ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
    ...(filters.dateTo ? { dateTo: filters.dateTo } : {})
  }
}

export function toAuditListRequest(filters: AuditLogFilters): IpcRequest<'audit-log:list'> {
  return { ...toAuditFilter(filters), page: filters.page, pageSize: filters.pageSize }
}

export function hasAuditFilters(filters: AuditLogFilters): boolean {
  return Object.keys(toAuditFilter(filters)).length > 0
}

export type AuditListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean; actions: string[]; entityTypes: string[] }
  | {
      status: 'ready'
      items: AuditLogRecord[]
      total: number
      actions: string[]
      entityTypes: string[]
    }

interface AuditApi {
  list: (request: IpcRequest<'audit-log:list'>) => Promise<IpcResult<IpcResponse<'audit-log:list'>>>
}

/** IPC yanıtını ekran durumuna çevirir; başarısız yanıt veya istisna hata durumudur. */
export async function loadAuditLogs(
  api: AuditApi,
  filters: AuditLogFilters
): Promise<AuditListState> {
  try {
    const result = await api.list(toAuditListRequest(filters))
    if (!result.ok) return { status: 'error', message: result.message }
    const { items, total, actions, entityTypes } = result.data
    if (total === 0) {
      return { status: 'empty', hasFilters: hasAuditFilters(filters), actions, entityTypes }
    }
    return { status: 'ready', items, total, actions, entityTypes }
  } catch {
    return { status: 'error', message: AUDIT_LOAD_ERROR }
  }
}

/** UTC ISO zamanını yerel tarih ve saate çevirir (gg.aa.yyyy ss:dd:ss). Geçersizse ham metin. */
export function formatLocalDateTime(iso: string, timeZone?: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {})
  }).format(date)
}

/** Kullanıcı/oturum hücresi: kullanıcı adı; yoksa tire. */
export function userText(record: Pick<AuditLogRecord, 'username'>): string {
  return record.username ?? '—'
}

/** Açıklama hücresi: varlık türü/numarası ve ayrıntı birleştirilir; hiçbiri yoksa tire. */
export function detailText(
  record: Pick<AuditLogRecord, 'entityType' | 'entityId' | 'details'>
): string {
  const entity = [entityTypeLabel(record.entityType), record.entityId]
    .filter((p): p is string => !!p)
    .join(' #')
  const parts = [entity, detailSummary(record.details)].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

/** Ayrıntı penceresinin görünümü: sabit alanlar ve okunur ayrıntı satırları. */
export function auditDetailFields(record: AuditLogRecord): { label: string; value: string }[] {
  return [
    { label: 'Tarih ve saat', value: formatLocalDateTime(record.createdAt, 'Europe/Istanbul') },
    { label: 'İşlem', value: actionLabelOf(record.action) },
    { label: 'İşlem kodu', value: record.action },
    { label: 'Varlık', value: entityTypeLabel(record.entityType) || '—' },
    { label: 'Kayıt no', value: record.entityId ?? '—' },
    { label: 'Kullanıcı', value: userText(record) }
  ]
}

/** Denetim kaydının açılabilecek ilgili kaydı; kimlik sayı değilse veya tür bilinmiyorsa null. */
export function auditRecordTarget(
  record: Pick<AuditLogRecord, 'entityType' | 'entityId'>
): RecordTarget | null {
  const id = Number(record.entityId)
  if (!Number.isSafeInteger(id) || id <= 0) return null
  switch (record.entityType) {
    case 'Invoice':
      return { kind: 'invoice', id }
    case 'AccountParty':
      return { kind: 'party', id }
    case 'CashAccount':
      return { kind: 'account', id }
    case 'Product':
      return { kind: 'product', id }
    default:
      return null
  }
}

/** Açılan kaydın durumu metinle: pasif kart veya iptal fatura; etkin kayıtta null. */
export function openedStatusText(opened: OpenedRecord): string | null {
  switch (opened.kind) {
    case 'invoice':
      return opened.record.status === 'CANCELLED' ? 'Bu fatura iptal edilmiş.' : null
    case 'party':
    case 'account':
    case 'product':
      return opened.record.isActive ? null : 'Bu kayıt pasife alınmış.'
  }
}

/** Önceki/sonraki kayda geçiş: listenin sınırında null. */
export function neighbourIndex(index: number, length: number, step: -1 | 1): number | null {
  const next = index + step
  return next >= 0 && next < length ? next : null
}
