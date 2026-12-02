import { z } from 'zod'

/**
 * 30 günlük nakit projeksiyonu (FR-46). Tutarlar tam sayı kuruştur.
 *
 * Formül: gün sonu = gün başı + o gün vadesi gelen tahsilatlar − o gün vadesi gelen ödemeler;
 * ilk günün başı = bugünkü kasa/banka mevcudu. Planlı tahsilat/ödeme = açık (kalanı olan) onaylı satış/alış
 * faturalarının kalan tutarı, vade gününe; vade yazılmamışsa düzenlendiği gün vadeli (peşin) sayılır.
 * Vadesi geçmiş açık faturalar ne zaman ödeneceği belli olmadığı için günlük çizgiye katılmaz; ayrıca
 * toplam olarak ve "gerçekleşirse" dönem sonu bakiyesiyle gösterilir (kullanıcı kararı, 01.12.2026).
 * Çek/senet (S7-A4.3): portföydeki alınan çek vade gününe tahsilat, verilen çek ödeme olarak girer
 * (cari bakiyeleri çek kaydında zaten düşmüştür; faturanın kalanı çek tutarı kadar azalır, çift
 * sayılmaz). Karar desteğidir; kesin değildir.
 */
export const CASHFLOW_HORIZON_DAYS = 30

export const projectionItemSchema = z.object({
  /** Fatura kalemlerinde dolu, çek/senet kalemlerinde null. */
  invoiceId: z.number().int().nullable(),
  /** Çek/senet kalemlerinde dolu, fatura kalemlerinde null. */
  chequeId: z.number().int().nullable(),
  /** Fatura numarası; çek/senet kaleminde "Çek 1001" gibi belge metni. */
  invoiceNumber: z.string().nullable(),
  /** SALES: tahsilat (giriş), PURCHASE: ödeme (çıkış). */
  type: z.enum(['SALES', 'PURCHASE']),
  accountPartyId: z.number().int(),
  partyName: z.string(),
  dueDate: z.string(),
  dueDateMissing: z.boolean(),
  amount: z.number().int().positive()
})

export const projectionDaySchema = z.object({
  date: z.string(),
  opening: z.number().int(),
  inflow: z.number().int().nonnegative(),
  outflow: z.number().int().nonnegative(),
  closing: z.number().int(),
  items: z.array(projectionItemSchema)
})

export const cashProjectionSchema = z.object({
  /** Bugün (Türkiye günü) ve son gün (bugün + 30). */
  startDate: z.string(),
  endDate: z.string(),
  /** Bugünkü kasa/banka mevcudu (bugüne kadarki tüm nakit hareketleri). */
  opening: z.number().int(),
  days: z.array(projectionDaySchema),
  totals: z.object({
    inflow: z.number().int().nonnegative(),
    outflow: z.number().int().nonnegative(),
    /** Son günün sonu = opening + inflow − outflow. */
    closing: z.number().int()
  }),
  /** Bakiyenin ilk kez eksiye düştüğü gün; düşmüyorsa null. */
  firstNegativeDate: z.string().nullable(),
  /** En düşük gün sonu bakiyesi ve günü. */
  lowest: z.object({ date: z.string(), closing: z.number().int() }),
  /** Vadesi geçmiş açık faturalar: çizgiye katılmaz. */
  overdue: z.object({
    receivable: z.number().int().nonnegative(),
    receivableCount: z.number().int().nonnegative(),
    payable: z.number().int().nonnegative(),
    payableCount: z.number().int().nonnegative(),
    /** Gecikmişler de gerçekleşirse son gün bakiyesi: totals.closing + receivable − payable. */
    closingIfSettled: z.number().int()
  })
})

export type ProjectionItem = z.output<typeof projectionItemSchema>
export type ProjectionDay = z.output<typeof projectionDaySchema>
export type CashProjection = z.output<typeof cashProjectionSchema>
