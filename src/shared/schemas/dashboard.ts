import { z } from 'zod'
import { dateOnly } from './report'

/** Son işlemler listesinde gösterilen kayıt sayısı. */
export const RECENT_ACTIVITY_LIMIT = 10

export const ACTIVITY_KINDS = [
  'SALES_INVOICE',
  'PURCHASE_INVOICE',
  'COLLECTION',
  'PAYMENT'
] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

/**
 * Ana sayfa dönemi (uçlar dahil). Verilmezse bugünün (Türkiye saati) içinde bulunduğu takvim ayı
 * kullanılır.
 */
export const dashboardSummaryRequestSchema = z
  .strictObject({
    startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı'),
    endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı')
  })
  .refine((v) => v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })
  .optional()

/** Onaylı satış faturalarından dönem cirosu. İptal edilen ve taslak faturalar sayılmaz. */
export const periodSalesSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  /** KDV hariç, iskontolar düşülmüş tutar (fatura ara toplamı). */
  netSales: z.number().int().nonnegative(),
  /** KDV dahil genel toplam. */
  grossSales: z.number().int().nonnegative(),
  invoiceCount: z.number().int().nonnegative()
})

/**
 * Tüm tutarlar tam sayı kuruştur. Bakiyeler kartlardaki alanlardan değil, cari ve kasa
 * hareketlerinden türetilir (pasif kartlar dahil; parası varsa toplamda görünür).
 */
export const dashboardSummarySchema = z.object({
  /** Tüm zamanların onaylı satış faturaları genel toplamı. */
  totalSales: z.number().int().nonnegative(),
  /** Tüm zamanların onaylı alış faturaları genel toplamı. */
  totalPurchases: z.number().int().nonnegative(),
  /** Kasa, banka ve POS hesap bakiyelerinin toplamı (eksi bakiye düşer). */
  cashAssets: z.number().int(),
  /** Hesap türüne göre bakiye toplamları; toplamları `cashAssets`'tir. */
  cashByType: z.object({
    cash: z.number().int(),
    bank: z.number().int(),
    pos: z.number().int()
  }),
  /** Net borcu olan carilerin net borç toplamı (toplam alacak). */
  totalReceivable: z.number().int().nonnegative(),
  /** Net alacağı olan carilerin net alacak toplamı (toplam borç). */
  totalPayable: z.number().int().nonnegative(),
  /** Seçilen dönemin cirosu. */
  period: periodSalesSchema,
  /** Karşılaştırma için hemen önceki dönemin cirosu. */
  previousPeriod: periodSalesSchema
})

export const recentActivitySchema = z.object({
  /** Kaynak ve kayıt numarasından türeyen benzersiz anahtar, örn. "INVOICE-12". */
  key: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  date: z.string(),
  /** Cari adı; carisi olmayan nakit hareketinde hesap adı. */
  partyName: z.string(),
  amount: z.number().int(),
  reference: z.string().nullable()
})

export const recentActivitiesSchema = z.object({
  items: z.array(recentActivitySchema)
})

export type DashboardSummaryRequest = z.output<typeof dashboardSummaryRequestSchema>
export type PeriodSales = z.output<typeof periodSalesSchema>
export type DashboardSummary = z.output<typeof dashboardSummarySchema>
export type RecentActivity = z.output<typeof recentActivitySchema>
