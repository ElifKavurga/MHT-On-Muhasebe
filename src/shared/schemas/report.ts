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
export const periodReportRequestSchema = z
  .strictObject({
    startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı'),
    endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı')
  })
  .refine((v) => v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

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

/** Fatura dışı gelir/gider (FR-34): dönemin geçerli kayıtları, kuruş. İptal edilenler sayılmaz. */
export const otherSideSchema = z.object({
  income: nonNegative,
  expense: nonNegative,
  incomeCount: nonNegative,
  expenseCount: nonNegative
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
 * Fark = satış−alış (KDV hariç) + fatura dışı gelir − fatura dışı gider (FR-34). Satılan malın
 * maliyeti bu farka girmez; ayrı `grossProfit` bölümünde (ağırlıklı ortalama maliyet, FR-18, S7-A5.2) verilir.
 */
export const periodReportSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  income: invoiceSideSchema,
  expense: invoiceSideSchema,
  /** Fatura dışı gelir ve gider (FR-34). */
  other: otherSideSchema,
  /** income.net - expense.net + other.income - other.expense */
  profit: cents,
  /**
   * Satış brüt kârı (S7-A5.2): maliyeti kayıtlı satışlar için KDV hariç net satış − satılan mal
   * maliyeti (iadeler düşülmüş). Maliyeti kayıtlı olmayan eski satışlar `unknownNet`te ayrı verilir ve
   * kâra girmez.
   */
  grossProfit: z.object({
    salesNet: cents,
    cost: cents,
    profit: cents,
    unknownNet: cents
  }),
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
