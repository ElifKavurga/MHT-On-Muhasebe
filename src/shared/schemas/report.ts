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
