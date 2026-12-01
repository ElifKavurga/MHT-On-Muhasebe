import { z } from 'zod'
import { dateOnly } from './report'

export const AUDIT_MAX_PAGE_SIZE = 200
export const AUDIT_DEFAULT_PAGE_SIZE = 50

/** Denetim kaydı satırı (salt okunur). `username` kayıtta kullanıcı yoksa `null` olur. */
export const auditLogRecordSchema = z.object({
  id: z.number().int(),
  userId: z.number().int().nullable(),
  username: z.string().nullable(),
  action: z.string(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  details: z.string().nullable(),
  /** UTC ISO 8601; ekranda yerel saate çevrilir. */
  createdAt: z.string()
})

const filterShape = {
  search: z.string().trim().max(120).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  entityType: z.string().trim().min(1).max(80).optional(),
  /** Türkiye gününe göre, uçlar dahil. */
  dateFrom: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı').optional(),
  dateTo: dateOnly('Bitiş tarihi geçerli bir tarih olmalı').optional()
}

const rangeInOrder = (v: { dateFrom?: string; dateTo?: string }): boolean =>
  v.dateFrom === undefined || v.dateTo === undefined || v.dateFrom <= v.dateTo
const RANGE_ERROR = { path: ['dateTo'], error: 'Bitiş tarihi başlangıç tarihinden önce olamaz' }

/** Süzgeçler (sayfa hariç): arama, eylem, varlık türü ve tarih aralığı. Dışa aktarma da bunu kullanır. */
export const auditLogFilterSchema = z.strictObject(filterShape).refine(rangeInOrder, RANGE_ERROR)

/** Liste isteği: süzgeçler ve sayfalama; en yeni kayıt üstte. */
export const auditLogListRequestSchema = z
  .strictObject({
    ...filterShape,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(AUDIT_MAX_PAGE_SIZE).default(AUDIT_DEFAULT_PAGE_SIZE)
  })
  .refine(rangeInOrder, RANGE_ERROR)

export const auditLogListResponseSchema = z.object({
  items: z.array(auditLogRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int(),
  /** Kayıtlarda geçen eylem türleri (süzgeç seçenekleri için). */
  actions: z.array(z.string()),
  /** Kayıtlarda geçen varlık türleri (süzgeç seçenekleri için). */
  entityTypes: z.array(z.string())
})

export type AuditLogRecord = z.output<typeof auditLogRecordSchema>
export type AuditLogFilter = z.output<typeof auditLogFilterSchema>
