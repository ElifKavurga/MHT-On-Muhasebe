import { z } from 'zod'

/**
 * Yazdırılabilen belgeler. HTML main süreçte, kayıtlı veriden üretilir; arayüz yalnızca belge türünü
 * (ve ileride kimliğini) gönderir. Yeni belge = buraya bir üye + main'deki `print-service.ts`
 * içinde bir şablon.
 */
export const printDocumentRequestSchema = z.discriminatedUnion('document', [
  /** Deneme sayfası (Ayarlar > Yazdırma): yazıcı ve PDF kurulumunu denemek için. */
  z.strictObject({ document: z.literal('test-page') })
])

export type PrintDocumentRequest = z.infer<typeof printDocumentRequestSchema>

export const printPreviewResponseSchema = z.object({ status: z.literal('opened') })

export const printSavePdfResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('saved'),
    /** Yalnızca dosya adı; klasör yolu arayüze gönderilmez. */
    fileName: z.string()
  }),
  z.object({ status: z.literal('cancelled') })
])
