import { z } from 'zod'
import { dateOnly } from './report'

/**
 * Alacak/borç yaşlandırma (FR-44). Dilimler vade tarihine göre gecikme günüdür; vade tarihi yazılmamış
 * fatura düzenlendiği gün vadeli (peşin) sayılır. Tutarlar tam sayı kuruştur.
 */
export const AGING_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus'] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]

export const AGING_SIDES = ['receivable', 'payable'] as const
export type AgingSide = (typeof AGING_SIDES)[number]

/** Rapor tarihi: o güne kadarki faturalar, iptaller ve ödemeler esas alınır. */
export const agingRequestSchema = z.strictObject({
  asOfDate: dateOnly('Rapor tarihi geçerli bir tarih olmalı')
})

const cents = z.number().int()
const nonNegative = z.number().int().nonnegative()

export const agingBucketsSchema = z.object({
  /** Vadesi gelmemiş (rapor tarihi dahil). */
  current: nonNegative,
  d1_30: nonNegative,
  d31_60: nonNegative,
  d61_90: nonNegative,
  d90plus: nonNegative
})

/** Bir carinin bir taraftaki (alacak: satış, borç: alış) yaşlandırması. */
export const agingRowSchema = z.object({
  accountPartyId: z.number().int(),
  code: z.string().nullable(),
  name: z.string(),
  isActive: z.boolean(),
  buckets: agingBucketsSchema,
  /**
   * Faturalara dağıtıldıktan sonra artan tahsilat (alacak tarafında) veya ödeme (borç tarafında);
   * o taraftaki açığı azaltır.
   */
  advance: nonNegative,
  /** Açık fatura kalanları toplamı − avans. Eksi olabilir (fazla tahsilat/ödeme). */
  total: cents,
  openInvoiceCount: nonNegative,
  /** En eski açık faturanın gecikme günü; açık fatura yoksa null. */
  maxDaysOverdue: z.number().int().nullable()
})

export const agingSideSchema = z.object({
  rows: z.array(agingRowSchema),
  totals: agingBucketsSchema.extend({ advance: nonNegative, total: cents })
})

export const agingReportSchema = z.object({
  asOfDate: z.string(),
  receivable: agingSideSchema,
  payable: agingSideSchema
})

export type AgingRequest = z.output<typeof agingRequestSchema>
export type AgingBuckets = z.output<typeof agingBucketsSchema>
export type AgingRow = z.output<typeof agingRowSchema>
export type AgingSideReport = z.output<typeof agingSideSchema>
export type AgingReport = z.output<typeof agingReportSchema>

/** Gecikme gününe göre dilim: 0 ve altı vadesi gelmemiş. */
export function agingBucket(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return 'current'
  if (daysOverdue <= 30) return 'd1_30'
  if (daysOverdue <= 60) return 'd31_60'
  if (daysOverdue <= 90) return 'd61_90'
  return 'd90plus'
}
