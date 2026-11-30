import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AuditLogRecord } from '@shared/schemas/audit-log'
import type { IpcResult } from '@shared/types/ipc'

export const AUDIT_PAGE_SIZE_OPTIONS = [25, 50, 100] as const
export const AUDIT_DEFAULT_PAGE_SIZE = 50
export const ALL_ACTIONS = 'all'
export const AUDIT_LOAD_ERROR = 'Denetim kayıtları yüklenemedi'

export interface AuditLogFilters {
  search: string
  /** `'all'` ya da kayıtlarda geçen bir eylem kodu. */
  action: string
  page: number
  pageSize: number
}

export const INITIAL_AUDIT_FILTERS: AuditLogFilters = {
  search: '',
  action: ALL_ACTIONS,
  page: 1,
  pageSize: AUDIT_DEFAULT_PAGE_SIZE
}

/** Bilinen eylem kodlarının Türkçe adı; bilinmeyen kod olduğu gibi gösterilir. */
export const ACTION_LABELS: Readonly<Record<string, string>> = {
  [AUDIT_ACTIONS.LOGIN]: 'Giriş yapıldı',
  [AUDIT_ACTIONS.LOGOUT]: 'Çıkış yapıldı',
  [AUDIT_ACTIONS.PASSWORD_CHANGE]: 'Parola değiştirildi',
  [AUDIT_ACTIONS.PASSWORD_RESET]: 'Parola sıfırlandı',
  [AUDIT_ACTIONS.RECOVERY_CODE_REGENERATE]: 'Kurtarma kodu yenilendi',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_CREATE]: 'Cari oluşturuldu',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_UPDATE]: 'Cari güncellendi',
  [AUDIT_ACTIONS.ACCOUNT_PARTY_ARCHIVE]: 'Cari pasife alındı',
  [AUDIT_ACTIONS.PRODUCT_CREATE]: 'Ürün eklendi',
  [AUDIT_ACTIONS.PRODUCT_UPDATE]: 'Ürün güncellendi',
  [AUDIT_ACTIONS.PRODUCT_ARCHIVE]: 'Ürün pasife alındı',
  [AUDIT_ACTIONS.CASH_ACCOUNT_CREATE]: 'Kasa/banka hesabı oluşturuldu',
  [AUDIT_ACTIONS.CASH_ACCOUNT_UPDATE]: 'Kasa/banka hesabı güncellendi',
  [AUDIT_ACTIONS.CASH_ACCOUNT_ARCHIVE]: 'Kasa/banka hesabı pasife alındı',
  [AUDIT_ACTIONS.CATEGORY_CREATE]: 'Kategori eklendi',
  [AUDIT_ACTIONS.CATEGORY_UPDATE]: 'Kategori güncellendi',
  [AUDIT_ACTIONS.CATEGORY_ARCHIVE]: 'Kategori pasife alındı',
  [AUDIT_ACTIONS.UNIT_CREATE]: 'Birim eklendi',
  [AUDIT_ACTIONS.UNIT_UPDATE]: 'Birim güncellendi',
  [AUDIT_ACTIONS.UNIT_ARCHIVE]: 'Birim pasife alındı',
  [AUDIT_ACTIONS.WAREHOUSE_CREATE]: 'Depo eklendi',
  [AUDIT_ACTIONS.WAREHOUSE_UPDATE]: 'Depo güncellendi',
  [AUDIT_ACTIONS.WAREHOUSE_ARCHIVE]: 'Depo pasife alındı',
  [AUDIT_ACTIONS.COMPANY_INFO_UPDATE]: 'Firma bilgileri güncellendi',
  [AUDIT_ACTIONS.INVOICE_CREATE]: 'Fatura oluşturuldu',
  [AUDIT_ACTIONS.INVOICE_CANCEL]: 'Fatura iptal edildi',
  [AUDIT_ACTIONS.INVOICE_DRAFT_CREATE]: 'Taslak fatura oluşturuldu',
  [AUDIT_ACTIONS.INVOICE_DRAFT_UPDATE]: 'Taslak fatura güncellendi',
  [AUDIT_ACTIONS.COLLECTION_CREATE]: 'Tahsilat alındı',
  [AUDIT_ACTIONS.PAYMENT_CREATE]: 'Ödeme yapıldı',
  [AUDIT_ACTIONS.CASH_TRANSFER]: 'Hesaplar arası virman yapıldı',
  [AUDIT_ACTIONS.INVOICE_PAYMENT_CREATE]: 'Fatura tahsilatı veya ödemesi girildi',
  [AUDIT_ACTIONS.BACKUP_MANUAL_CREATE]: 'Elle yedek alındı',
  [AUDIT_ACTIONS.BACKUP_FOLDER_SAVE]: 'Yedek klasöre kaydedildi',
  [AUDIT_ACTIONS.BACKUP_RESTORE]: 'Yedekten geri yüklendi',
  [AUDIT_ACTIONS.GOOGLE_CONNECT]: 'Google hesabı bağlandı',
  [AUDIT_ACTIONS.GOOGLE_DISCONNECT]: 'Google bağlantısı kesildi',
  [AUDIT_ACTIONS.LIST_EXPORT]: 'Liste dışa aktarıldı'
}

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

/** Arama, eylem veya sayfa boyutu değişince sayfa 1'e döner. */
export function withAuditFilterChange(
  current: AuditLogFilters,
  patch: Partial<Pick<AuditLogFilters, 'search' | 'action' | 'pageSize'>>
): AuditLogFilters {
  return { ...current, ...patch, page: 1 }
}

export function toAuditListRequest(filters: AuditLogFilters): IpcRequest<'audit-log:list'> {
  const search = filters.search.trim()
  return {
    ...(search ? { search } : {}),
    ...(filters.action !== ALL_ACTIONS ? { action: filters.action } : {}),
    page: filters.page,
    pageSize: filters.pageSize
  }
}

export function hasAuditFilters(filters: AuditLogFilters): boolean {
  return filters.search.trim() !== '' || filters.action !== ALL_ACTIONS
}

export type AuditListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean; actions: string[] }
  | { status: 'ready'; items: AuditLogRecord[]; total: number; actions: string[] }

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
    const { items, total, actions } = result.data
    if (total === 0) return { status: 'empty', hasFilters: hasAuditFilters(filters), actions }
    return { status: 'ready', items, total, actions }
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
  const entity = [record.entityType, record.entityId].filter((p): p is string => !!p).join(' #')
  const parts = [entity, record.details].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : '—'
}
