import { z } from 'zod'

/** "YYYY-AA-GG" biçiminde gerçek bir takvim günü. */
export const dateOnly = (message: string) =>
  z
    .string({ error: message })
    .regex(/^\d{4}-\d{2}-\d{2}$/, message)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`)
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
    }, message)

/** Rapor aralığı: iki uç da dahil, "YYYY-AA-GG". */
export const profitLossRequestSchema = z
  .strictObject({
    startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı'),
    endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı')
  })
  .refine((v) => v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

/** Tüm tutarlar tam sayı kuruştur; kar/zarar ve KDV farkı negatif olabilir. */
export const profitLossReportSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  totalSales: z.number().int().nonnegative(),
  totalPurchases: z.number().int().nonnegative(),
  totalVatCollected: z.number().int().nonnegative(),
  totalVatPaid: z.number().int().nonnegative(),
  netVatPosition: z.number().int(),
  totalCollections: z.number().int().nonnegative(),
  totalPayments: z.number().int().nonnegative(),
  grossProfit: z.number().int(),
  /** Aralıktaki onaylı fatura ve nakit hareketi sayısı; 0 ise rapor boştur. */
  invoiceCount: z.number().int().nonnegative(),
  cashMovementCount: z.number().int().nonnegative()
})

export type ProfitLossRequest = z.output<typeof profitLossRequestSchema>
export type ProfitLossReport = z.output<typeof profitLossReportSchema>

/** Dönem raporu isteği: kâr/zarar raporuyla aynı aralık kuralı (uçlar dahil). */
export const periodReportRequestSchema = profitLossRequestSchema

const cents = z.number().int()
const nonNegative = z.number().int().nonnegative()

/** Onaylı faturalardan bir taraf (gelir: satış, gider: alış). İptal ve taslak sayılmaz. */
export const invoiceSideSchema = z.object({
  /** KDV hariç, iskontolar düşülmüş. */
  net: nonNegative,
  vat: nonNegative,
  /** KDV dahil genel toplam. */
  gross: nonNegative,
  invoiceCount: nonNegative
})

/** Bir kasa/banka/POS hesabının dönem hareketi. */
export const cashAccountPeriodSchema = z.object({
  accountId: z.number().int(),
  name: z.string(),
  type: z.enum(['CASH', 'BANK', 'POS']),
  isActive: z.boolean(),
  /** Dönem başından önceki tüm hareketlerin toplamı. */
  opening: cents,
  /** Dönem içinde açılan hesabın açılış bakiyesi hareketi. */
  openingEntries: cents,
  /** Tahsilat ve diğer girişler (virman ve açılış hariç). */
  inflow: nonNegative,
  /** Ödeme ve diğer çıkışlar (virman ve açılış hariç). */
  outflow: nonNegative,
  transferIn: nonNegative,
  transferOut: nonNegative,
  /** opening + openingEntries + inflow - outflow + transferIn - transferOut */
  closing: cents
})

/**
 * Dönem raporu (FR-43): gelir, gider, fark, KDV ve nakit. Tüm tutarlar tam sayı kuruştur.
 * Kâr, bu sürümde satış ve alış faturalarının KDV hariç farkıdır; satılan malın maliyeti (ağırlıklı
 * ortalama, FR-18) ve fatura dışı gelir/gider (FR-34) Sprint 7'dedir.
 */
export const periodReportSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  income: invoiceSideSchema,
  expense: invoiceSideSchema,
  /** income.net - expense.net */
  profit: cents,
  vat: z.object({
    /** Satış faturalarında hesaplanan KDV. */
    collected: nonNegative,
    /** Alış faturalarında indirilecek KDV. */
    paid: nonNegative,
    /** collected - paid; artı ödenecek, eksi devreden. */
    net: cents
  }),
  cash: z.object({
    opening: cents,
    openingEntries: cents,
    inflow: nonNegative,
    outflow: nonNegative,
    /** Virmanlar hesaplar arasında sıfırlanır; toplamda yer almaz. */
    closing: cents,
    accounts: z.array(cashAccountPeriodSchema)
  }),
  /** Aralıkta onaylı fatura da nakit hareketi de yoksa true. */
  isEmpty: z.boolean()
})

export type PeriodReportRequest = z.output<typeof periodReportRequestSchema>
export type InvoiceSide = z.output<typeof invoiceSideSchema>
export type CashAccountPeriod = z.output<typeof cashAccountPeriodSchema>
export type PeriodReport = z.output<typeof periodReportSchema>
