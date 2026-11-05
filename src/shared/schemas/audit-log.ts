import { z } from 'zod'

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

/** Liste isteği: eylem/detay metninde arama, eylem türü süzgeci ve sayfalama. */
export const auditLogListRequestSchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  action: z.string().trim().min(1).max(80).optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(AUDIT_MAX_PAGE_SIZE).default(AUDIT_DEFAULT_PAGE_SIZE)
})

export const auditLogListResponseSchema = z.object({
  items: z.array(auditLogRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int(),
  /** Kayıtlarda geçen eylem türleri (süzgeç seçenekleri için). */
  actions: z.array(z.string())
})

export type AuditLogRecord = z.output<typeof auditLogRecordSchema>
