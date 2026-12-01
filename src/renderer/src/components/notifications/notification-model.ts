import type {
  NotificationEntityType,
  NotificationFilter,
  NotificationListResponse,
  NotificationRecord,
  NotificationSeverity,
  NotificationUnreadResponse
} from '@shared/schemas/notification'
import type { IpcResult } from '@shared/types/ipc'
import type { RecordTarget } from '@renderer/pages/dashboard/record-target'

/**
 * Bildirim merkezi görünüm modeli (FR-48). Önem her zaman renk + metin + ikonla gösterilir; bildirimler
 * karar desteğidir (BR-14).
 */

/** Zil dakikada bir, pencere öne gelince ve panelde bir işlem yapılınca yenilenir. */
export const NOTIFICATION_REFRESH_MS = 60_000
/** Panel veya ayrıntı penceresinde değişiklik olunca zilin sayısı hemen yenilensin diye. */
export const NOTIFICATIONS_CHANGED_EVENT = 'mht:notifications-changed'
export const NOTIFICATION_PAGE_SIZE = 20

export const SEVERITY_LABELS: Record<NotificationSeverity, string> = {
  INFO: 'Bilgi',
  WARNING: 'Uyarı',
  CRITICAL: 'Kritik'
}

/** Ant Design Tag rengi; durum renkleri yalnızca önem için. */
export const SEVERITY_TAG: Record<NotificationSeverity, string> = {
  INFO: 'processing',
  WARNING: 'warning',
  CRITICAL: 'error'
}

export const FILTER_OPTIONS: readonly { value: NotificationFilter; label: string }[] = [
  { value: 'unread', label: 'Okunmamış' },
  { value: 'open', label: 'Açık' },
  { value: 'all', label: 'Tümü' }
]

export const SEVERITY_FILTER_OPTIONS: readonly {
  value: NotificationSeverity | 'ALL'
  label: string
}[] = [
  { value: 'ALL', label: 'Tüm önemler' },
  { value: 'CRITICAL', label: 'Kritik' },
  { value: 'WARNING', label: 'Uyarı' },
  { value: 'INFO', label: 'Bilgi' }
]

export const LIST_ERROR = 'Bildirimler yüklenemedi'
export const UNREAD_ERROR = 'Bildirim sayısı okunamadı'
export const MARK_ERROR = 'Bildirim güncellenemedi. Tekrar deneyin.'

const ENTITY_KIND: Record<NotificationEntityType, RecordTarget['kind']> = {
  PRODUCT: 'product',
  INVOICE: 'invoice',
  ACCOUNT_PARTY: 'party',
  CASH_ACCOUNT: 'account'
}

/** Bildirimin ilgili kaydı; kayda bağlı olmayan bildirimde null. */
export function notificationTarget(
  n: Pick<NotificationRecord, 'entityType' | 'entityId'>
): RecordTarget | null {
  if (n.entityType === null || n.entityId === null) return null
  return { kind: ENTITY_KIND[n.entityType], id: n.entityId }
}

/** "Kayda git" düğmesinin metni. */
export const TARGET_LABELS: Record<RecordTarget['kind'], string> = {
  invoice: 'Faturayı aç',
  party: 'Cariyi aç',
  product: 'Stok hareketlerini aç',
  account: 'Hesap hareketlerini aç'
}

/** Zil rozeti: 99'dan fazlası "99+". */
export function badgeText(unread: number): string {
  return unread > 99 ? '99+' : String(unread)
}

/** Zilin ekran okuyucu metni ve ipucu. */
export function bellLabel(s: NotificationUnreadResponse): string {
  if (s.unread === 0) return 'Bildirimler: okunmamış yok'
  const highest = s.highest
    ? `, en yüksek önem ${SEVERITY_LABELS[s.highest].toLocaleLowerCase('tr')}`
    : ''
  return `Bildirimler: ${String(s.unread)} okunmamış${highest}`
}

/** Bildirimin durumu metinle: kapandı / okunmadı / okundu. */
export function stateText(n: Pick<NotificationRecord, 'readAt' | 'resolvedAt'>): string {
  if (n.resolvedAt) return 'Kapandı (koşul ortadan kalktı)'
  return n.readAt ? 'Okundu' : 'Okunmadı'
}

export type UnreadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: NotificationUnreadResponse }

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: NotificationListResponse }

export interface NotificationApi {
  list: (request?: {
    filter?: NotificationFilter
    severity?: NotificationSeverity
    page?: number
    pageSize?: number
  }) => Promise<IpcResult<NotificationListResponse>>
  unreadCount: () => Promise<IpcResult<NotificationUnreadResponse>>
  markRead: (request: { id: number }) => Promise<IpcResult<{ marked: number }>>
  markAllRead: () => Promise<IpcResult<{ marked: number }>>
}

export async function loadUnread(api: NotificationApi): Promise<UnreadState> {
  try {
    const r = await api.unreadCount()
    return r.ok ? { status: 'ready', data: r.data } : { status: 'error', message: r.message }
  } catch {
    return { status: 'error', message: UNREAD_ERROR }
  }
}

export interface ListFilters {
  filter: NotificationFilter
  severity: NotificationSeverity | 'ALL'
  page: number
}

export const DEFAULT_LIST_FILTERS: ListFilters = { filter: 'unread', severity: 'ALL', page: 1 }

export async function loadList(api: NotificationApi, f: ListFilters): Promise<ListState> {
  try {
    const r = await api.list({
      filter: f.filter,
      page: f.page,
      pageSize: NOTIFICATION_PAGE_SIZE,
      ...(f.severity === 'ALL' ? {} : { severity: f.severity })
    })
    return r.ok ? { status: 'ready', data: r.data } : { status: 'error', message: r.message }
  } catch {
    return { status: 'error', message: LIST_ERROR }
  }
}

/** Okundu işaretleme; hata metni döner (başarıda null). */
export async function markRead(api: NotificationApi, id: number): Promise<string | null> {
  try {
    const r = await api.markRead({ id })
    return r.ok ? null : r.message
  } catch {
    return MARK_ERROR
  }
}

export async function markAllRead(api: NotificationApi): Promise<string | null> {
  try {
    const r = await api.markAllRead()
    return r.ok ? null : r.message
  } catch {
    return MARK_ERROR
  }
}

/** Boş liste metni süzgece göre. */
export function emptyText(filter: NotificationFilter): { title: string; description: string } {
  if (filter === 'unread') {
    return {
      title: 'Okunmamış bildirim yok',
      description: 'Kritik stok, vade, sıra dışı gider ve riskli tahsilat uyarıları burada görünür'
    }
  }
  if (filter === 'open') {
    return { title: 'Açık bildirim yok', description: 'Uyarı koşulu olan kayıt bulunmuyor' }
  }
  return { title: 'Henüz bildirim yok', description: 'Uyarı oluştukça burada listelenir' }
}
