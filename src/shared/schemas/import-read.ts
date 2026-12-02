import { z } from 'zod'
import { IMPORT_TEMPLATE_KINDS } from '../constants/import-templates'

/** Dosya seçtirip okur; sınırlar: 5 MB, 5.000 veri satırı, 50 sütun. */
export const IMPORT_MAX_ROWS = 5000
export const IMPORT_MAX_COLUMNS = 50
export const IMPORT_PREVIEW_ROWS = 10

export const importReadRequestSchema = z.strictObject({ kind: z.enum(IMPORT_TEMPLATE_KINDS) })

export const importReadResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('read'),
    /** Okunan veriyi main süreçte tutan oturumun kimliği (doğrulama ve kayıt adımları bunu kullanır). */
    token: z.string(),
    kind: z.enum(IMPORT_TEMPLATE_KINDS),
    /** Yalnızca dosya adı; klasör yolu arayüze gönderilmez. */
    fileName: z.string(),
    sheetName: z.string(),
    headers: z.array(z.string()),
    rowCount: z.number().int().nonnegative(),
    /** İlk satırlar, hücreler metin olarak. */
    preview: z.array(z.array(z.string())),
    /** Şablon sütunu sırasında önerilen dosya sütunu dizini. */
    suggestedMapping: z.array(z.number().int().nullable())
  }),
  z.object({ status: z.literal('cancelled') })
])
