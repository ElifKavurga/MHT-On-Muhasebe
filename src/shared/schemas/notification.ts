import { z } from 'zod'

/** Bildirim önemi: bilgi, uyarı, kritik. Arayüzde renk + metin + ikonla gösterilir. */
export const NOTIFICATION_SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'] as const
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number]

/** İlgili kayda gitmek için varlık türü. */
export const NOTIFICATION_ENTITY_TYPES = [
  'PRODUCT',
  'INVOICE',
  'ACCOUNT_PARTY',
  'CASH_ACCOUNT'
] as const
export type NotificationEntityType = (typeof NOTIFICATION_ENTITY_TYPES)[number]

export const NOTIFICATION_FILTERS = ['unread', 'open', 'all'] as const
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]

export const NOTIFICATION_PAGE_SIZE_MAX = 100

/**
 * Liste isteği. unread: okunmamış açık bildirimler; open: koşulu süren (açık) bildirimler; all: kapananlar
 * dahil hepsi. Önem süzgeci isteğe bağlıdır.
 */
export const notificationListFiltersSchema = z.strictObject({
  filter: z.enum(NOTIFICATION_FILTERS).default('open'),
  severity: z.enum(NOTIFICATION_SEVERITIES).optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(NOTIFICATION_PAGE_SIZE_MAX).default(25)
})

/** İstek verilmezse varsayılanlar: açık bildirimler, ilk sayfa, 25 satır. */
export const notificationListRequestSchema = notificationListFiltersSchema.optional()

export const notificationIdRequestSchema = z.strictObject({
  id: z.number().int().positive()
})

export const notificationRecordSchema = z.object({
  id: z.number().int(),
  ruleCode: z.string(),
  severity: z.enum(NOTIFICATION_SEVERITIES),
  entityType: z.enum(NOTIFICATION_ENTITY_TYPES).nullable(),
  entityId: z.number().int().nullable(),
  title: z.string(),
  /** Hangi kural, hangi eşik, hangi değer: karar desteği için okunabilir gerekçe. */
  reason: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  readAt: z.string().nullable(),
  /** Koşul ortadan kalkınca dolar; açık bildirimde null. */
  resolvedAt: z.string().nullable()
})

export const notificationListResponseSchema = z.object({
  items: z.array(notificationRecordSchema),
  total: z.number().int().nonnegative(),
  /** Okunmamış açık bildirim sayısı (süzgeçten bağımsız). */
  unread: z.number().int().nonnegative()
})

export const notificationUnreadResponseSchema = z.object({
  unread: z.number().int().nonnegative(),
  /** Okunmamış açık bildirimlerin en yüksek önemi; yoksa null. */
  highest: z.enum(NOTIFICATION_SEVERITIES).nullable()
})

export const notificationMarkResponseSchema = z.object({
  /** Okundu yapılan bildirim sayısı. */
  marked: z.number().int().nonnegative()
})

export type NotificationListRequest = z.output<typeof notificationListFiltersSchema>
export type NotificationRecord = z.output<typeof notificationRecordSchema>
export type NotificationListResponse = z.output<typeof notificationListResponseSchema>
export type NotificationUnreadResponse = z.output<typeof notificationUnreadResponseSchema>
