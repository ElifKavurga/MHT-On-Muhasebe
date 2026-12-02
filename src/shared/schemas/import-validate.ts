import { z } from 'zod'

/** Hata raporu ekranda en fazla bu kadar hata gösterir; tamamı indirilen dosyadadır. */
export const IMPORT_MAX_SHOWN_ERRORS = 100

const mapping = z.array(z.number().int().min(0).nullable()).max(50)

export const importValidateRequestSchema = z.strictObject({
  token: z.string().min(1).max(64),
  /** Şablon sütunu sırasında dosya sütunu dizini; eşlenmeyen null. */
  mapping
})

export const importErrorSchema = z.object({
  /** Dosyadaki (Excel) satır numarası. */
  row: z.number().int().positive(),
  field: z.string(),
  message: z.string()
})

export const importValidateResponseSchema = z.object({
  totalRows: z.number().int().nonnegative(),
  validRows: z.number().int().nonnegative(),
  invalidRows: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
  errors: z.array(importErrorSchema)
})

export const importErrorReportRequestSchema = z.strictObject({ token: z.string().min(1).max(64) })

export const importErrorReportResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('saved'), fileName: z.string() }),
  z.object({ status: z.literal('cancelled') })
])

export const importCommitRequestSchema = z.strictObject({ token: z.string().min(1).max(64) })

export const importCommitResponseSchema = z.object({
  kind: z.enum(['product', 'account-party']),
  imported: z.number().int().positive()
})
