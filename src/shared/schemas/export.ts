import { z } from 'zod'
import { accountPartyListRequestSchema } from './account-party'
import { agingRequestSchema } from './aging'
import { auditLogFilterSchema } from './audit-log'
import { cashDayRequestSchema } from './cash-day'
import { partySummaryRequestSchema } from './party-summary'
import { productListRequestSchema } from './product'
import { productSummaryRequestSchema } from './product-summary'
import { periodReportRequestSchema } from './report'

/** Dışa aktarma biçimi: Excel çalışma kitabı veya CSV (UTF-8 BOM, ";" ayırıcı). */
export const EXPORT_FORMATS = ['xlsx', 'csv'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

const format = z.enum(EXPORT_FORMATS)

/**
 * Dışa aktarılabilen listeler. Süzgeçler o listenin kendi istek şemasıdır (sayfa alanları hariç):
 * dışa aktarma ekrandaki süzgeçle tüm sayfaları kapsar. Yeni liste = buraya bir üye + main'deki
 * kayıt defterine (`list-exporters.ts`) bir giriş + sayfasına bir satır.
 */
export const exportListRequestSchema = z.discriminatedUnion('list', [
  z.strictObject({
    list: z.literal('account-party'),
    format,
    filters: accountPartyListRequestSchema.omit({ page: true, pageSize: true })
  }),
  z.strictObject({
    list: z.literal('product'),
    format,
    filters: productListRequestSchema.omit({ page: true, pageSize: true })
  }),
  /** Dönem raporu (Raporlar sayfası): süzgeç ekrandaki tarih aralığıdır. */
  z.strictObject({
    list: z.literal('period-report'),
    format,
    filters: periodReportRequestSchema
  }),
  /** Alacak/borç yaşlandırma (iki taraf tek dosyada, "Taraf" sütunuyla); süzgeç rapor tarihidir. */
  z.strictObject({
    list: z.literal('aging'),
    format,
    filters: agingRequestSchema
  }),
  /** Cari özet raporu; süzgeç ekrandaki dönem, tür ve durumdur. */
  z.strictObject({
    list: z.literal('party-summary'),
    format,
    filters: partySummaryRequestSchema
  }),
  /** Ürün özet raporu; süzgeç ekrandaki dönem ve durumdur. */
  z.strictObject({
    list: z.literal('product-summary'),
    format,
    filters: productSummaryRequestSchema
  }),
  /** 30 günlük nakit akışı (gün ve fatura satırları); süzgeç yok, her zaman bugünden başlar. */
  z.strictObject({
    list: z.literal('cashflow'),
    format,
    filters: z.strictObject({})
  }),
  /** Gün sonu kasa raporu (hesap özeti ve günün hareketleri); süzgeç ekrandaki gün ve hesaptır. */
  z.strictObject({
    list: z.literal('cash-day'),
    format,
    filters: cashDayRequestSchema
  }),
  /** Denetim kaydı; süzgeç ekrandaki arama, işlem, varlık türü ve tarih aralığıdır. */
  z.strictObject({
    list: z.literal('audit-log'),
    format,
    filters: auditLogFilterSchema
  })
])

export type ExportListName = z.infer<typeof exportListRequestSchema>['list']

export const exportListResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('saved'),
    /** Yalnızca dosya adı; klasör yolu arayüze gönderilmez. */
    fileName: z.string(),
    rowCount: z.number().int().nonnegative()
  }),
  z.object({ status: z.literal('cancelled') })
])
