import { z } from 'zod'
import { AGING_SIDES, agingRequestSchema } from './aging'
import { cashDayRequestSchema } from './cash-day'
import { periodReportRequestSchema } from './report'

/**
 * Yazdırılabilen belgeler. HTML main süreçte, kayıtlı veriden üretilir; arayüz yalnızca belge türünü
 * (ve gerekiyorsa kaydın kimliğini) gönderir. Yeni belge = buraya bir üye + main'deki `print-service.ts`
 * içinde bir şablon.
 */
export const printDocumentRequestSchema = z.discriminatedUnion('document', [
  /** Deneme sayfası (Ayarlar > Yazdırma): yazıcı ve PDF kurulumunu denemek için. */
  z.strictObject({ document: z.literal('test-page') }),
  /** A4 fatura (satış/alış; taslak ve iptal işaretli). */
  z.strictObject({ document: z.literal('invoice'), id: z.number().int().positive() }),
  /** 80 mm dar fiş (hızlı satış). */
  z.strictObject({ document: z.literal('receipt'), id: z.number().int().positive() }),
  /** Cari hesap ekstresi: tüm hareketler (ekrandaki "Cari hareketleri" gibi). */
  z.strictObject({
    document: z.literal('account-statement'),
    accountPartyId: z.number().int().positive()
  }),
  /** Dönem raporu; süzgeç ekrandaki tarih aralığıdır. */
  z.strictObject({ document: z.literal('period-report'), filters: periodReportRequestSchema }),
  /** Yaşlandırma; ekrandaki rapor tarihi ve seçili taraf (alacak/borç). */
  z.strictObject({
    document: z.literal('aging'),
    filters: agingRequestSchema,
    side: z.enum(AGING_SIDES)
  }),
  /** Gün sonu kasa raporu; ekrandaki gün ve hesap (null: tüm hesaplar). */
  z.strictObject({ document: z.literal('cash-day'), filters: cashDayRequestSchema })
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
