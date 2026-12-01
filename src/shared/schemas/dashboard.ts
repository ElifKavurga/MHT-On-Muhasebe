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
  reference: z.string().nullable(),
  /** İlgili kayda gitmek için: fatura satırında fatura, nakit hareketinde cari veya hesap. */
  invoiceId: z.number().int().nullable(),
  accountPartyId: z.number().int().nullable(),
  cashAccountId: z.number().int().nullable()
})

/** Yaklaşan vade penceresi (gün) ayarı; ekranı yok. Vadesi bugünden bu kadar gün içinde olan faturalar listelenir. */
export const DUE_SOON_DAYS_KEY = 'dashboard.due_soon_days'
export const DEFAULT_DUE_SOON_DAYS = 7
/** Ana sayfa bloklarında gösterilen en fazla satır; toplam adet ayrıca döner. */
export const DASHBOARD_LIST_LIMIT = 8

export const upcomingDueSchema = z.object({
  invoiceId: z.number().int(),
  invoiceNumber: z.string().nullable(),
  type: z.enum(['SALES', 'PURCHASE']),
  accountPartyId: z.number().int(),
  partyName: z.string(),
  /** Vade tarihi; faturada vade yoksa düzenleme tarihi (peşin sayılır). */
  dueDate: z.string(),
  /** Faturada vade tarihi yazılı değilse true. */
  dueDateMissing: z.boolean(),
  /** Bugüne göre gün farkı; negatif gecikmiş demektir. */
  daysLeft: z.number().int(),
  /** Kalan tutar (KDV dahil), kuruş. */
  remaining: z.number().int().positive()
})

export const upcomingDuesSchema = z.object({
  /** Yaklaşan vade penceresi (gün). */
  soonDays: z.number().int().positive(),
  /** En eski vade önce, en fazla `DASHBOARD_LIST_LIMIT` satır. */
  items: z.array(upcomingDueSchema),
  overdue: z.object({ count: z.number().int(), amount: z.number().int() }),
  upcoming: z.object({ count: z.number().int(), amount: z.number().int() })
})

export const criticalStockItemSchema = z.object({
  productId: z.number().int(),
  code: z.string().nullable(),
  name: z.string(),
  unit: z.string(),
  /** Stok hareketlerinden türeyen bakiye; eksi olabilir. */
  stock: z.number().int(),
  criticalLevel: z.number().int().nonnegative()
})

export const criticalStockSchema = z.object({
  /** Kritik seviyeye en çok inmiş önce, en fazla `DASHBOARD_LIST_LIMIT` satır. */
  items: z.array(criticalStockItemSchema),
  total: z.number().int().nonnegative()
})

export type UpcomingDue = z.output<typeof upcomingDueSchema>
export type UpcomingDues = z.output<typeof upcomingDuesSchema>
export type CriticalStockItem = z.output<typeof criticalStockItemSchema>
export type CriticalStock = z.output<typeof criticalStockSchema>

export const recentActivitiesSchema = z.object({
  items: z.array(recentActivitySchema)
})

/** Ana sayfa grafiklerinin kapsadığı ay sayısı (bu ay dahil). */
export const CHART_MONTHS = 12

export const INVOICE_CHART_STATUSES = ['PAID', 'PARTIAL', 'UNPAID', 'DRAFT', 'CANCELLED'] as const
export type InvoiceChartStatus = (typeof INVOICE_CHART_STATUSES)[number]

/** Bir ayın satış ve nakit toplamları; tutarlar tam sayı kuruştur. */
export const monthlyTotalsSchema = z.object({
  /** "YYYY-AA" */
  month: z.string(),
  /** Onaylı satış faturaları, KDV hariç (ciro kartıyla aynı tanım). */
  sales: z.number().int().nonnegative(),
  /** Kasa/banka girişleri; virman ve açılış bakiyesi hariç. */
  cashIn: z.number().int().nonnegative(),
  /** Kasa/banka çıkışları; virman ve açılış bakiyesi hariç. */
  cashOut: z.number().int().nonnegative()
})

/** Satış faturalarının durum dağılımı; tutar KDV dahil genel toplamdır. */
export const invoiceStatusCountSchema = z.object({
  status: z.enum(INVOICE_CHART_STATUSES),
  count: z.number().int().nonnegative(),
  amount: z.number().int().nonnegative()
})

export const dashboardChartsSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  /** En eski aydan bu aya, boş aylar sıfırla. */
  months: z.array(monthlyTotalsSchema),
  /** `INVOICE_CHART_STATUSES` sırasıyla, adedi sıfır olanlar dahil. */
  invoiceStatus: z.array(invoiceStatusCountSchema)
})

export type MonthlyTotals = z.output<typeof monthlyTotalsSchema>
export type InvoiceStatusCount = z.output<typeof invoiceStatusCountSchema>
export type DashboardCharts = z.output<typeof dashboardChartsSchema>
export type DashboardSummaryRequest = z.output<typeof dashboardSummaryRequestSchema>
export type PeriodSales = z.output<typeof periodSalesSchema>
export type DashboardSummary = z.output<typeof dashboardSummarySchema>
export type RecentActivity = z.output<typeof recentActivitySchema>
