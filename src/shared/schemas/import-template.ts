import { z } from 'zod'
import { IMPORT_TEMPLATE_KINDS } from '../constants/import-templates'

export const importTemplateSaveRequestSchema = z.strictObject({
  kind: z.enum(IMPORT_TEMPLATE_KINDS)
})

export const importTemplateSaveResponseSchema = z.discriminatedUnion('status', [
  /** Yalnızca dosya adı; klasör yolu arayüze gönderilmez. */
  z.object({ status: z.literal('saved'), fileName: z.string() }),
  z.object({ status: z.literal('cancelled') })
])
