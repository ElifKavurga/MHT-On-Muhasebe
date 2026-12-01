import { z } from 'zod'

/**
 * Yazdırılabilen belgeler. HTML main süreçte, kayıtlı veriden üretilir; arayüz yalnızca belge türünü
 * (ve gerekiyorsa kaydın kimliğini) gönderir. Yeni belge = buraya bir üye + main'deki `print-service.ts`
 * içinde bir şablon.
 */
export const printDocumentRequestSchema = z.discriminatedUnion('document', [
  /** Deneme sayfası (Ayarlar > Yazdırma): yazıcı ve PDF kurulumunu denemek için. */
  z.strictObject({ document: z.literal('test-page') }),
  /** A4 fatura (satış/alış; taslak ve iptal işaretli). */
  z.strictObject({ document: z.literal('invoice'), id: z.number().int().positive() })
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
