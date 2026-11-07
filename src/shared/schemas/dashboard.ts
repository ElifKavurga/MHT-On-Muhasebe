import { z } from 'zod'

/** Son işlemler listesinde gösterilen kayıt sayısı. */
export const RECENT_ACTIVITY_LIMIT = 10

export const ACTIVITY_KINDS = [
  'SALES_INVOICE',
  'PURCHASE_INVOICE',
  'COLLECTION',
  'PAYMENT'
] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

/** Tüm tutarlar tam sayı kuruştur. */
export const dashboardSummarySchema = z.object({
  /** Onaylı satış faturalarının genel toplamı. */
  totalSales: z.number().int().nonnegative(),
  /** Onaylı alış faturalarının genel toplamı. */
  totalPurchases: z.number().int().nonnegative(),
  /** Kasa, banka ve POS hesap bakiyelerinin toplamı (eksi bakiye düşer). */
  cashAssets: z.number().int(),
  /** Net borcu olan carilerin net borç toplamı. */
  totalReceivable: z.number().int().nonnegative(),
  /** Net alacağı olan carilerin net alacak toplamı. */
  totalPayable: z.number().int().nonnegative()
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

export type DashboardSummary = z.output<typeof dashboardSummarySchema>
export type RecentActivity = z.output<typeof recentActivitySchema>
