import { z } from 'zod'
import { ACCOUNT_PARTY_TYPES } from '../types/account-party'
import { dateOnly } from './report'

/** Cari özet raporu (FR-49): seçilen dönemde cari bazında bakiye ve hareket özeti. Tutarlar kuruştur. */

export const PARTY_STATUS_FILTERS = ['all', 'active', 'passive'] as const
export type PartyStatusFilter = (typeof PARTY_STATUS_FILTERS)[number]

export const partySummaryRequestSchema = z
  .strictObject({
    startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı'),
    endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı'),
    /** Verilmezse tüm türler. "Müşteri" seçilince hem müşteri hem tedarikçi olanlar da gelir. */
    type: z.enum(ACCOUNT_PARTY_TYPES).optional(),
    status: z.enum(PARTY_STATUS_FILTERS).default('all')
  })
  .refine((v) => v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

const cents = z.number().int()
const nonNegative = z.number().int().nonnegative()

/** Bakiye işareti cari ekstresiyle aynıdır: artı = cari borçlu (alacağımız), eksi = biz borçluyuz. */
export const partySummaryRowSchema = z.object({
  accountPartyId: z.number().int(),
  code: z.string().nullable(),
  name: z.string(),
  type: z.enum(ACCOUNT_PARTY_TYPES),
  isActive: z.boolean(),
  /** Dönem başından önceki hareketlerin borç − alacak toplamı. */
  opening: cents,
  /** Dönem içi borç (satış faturası, ödeme, alış iptali). */
  debit: nonNegative,
  /** Dönem içi alacak (alış faturası, tahsilat, satış iptali). */
  credit: nonNegative,
  /** opening + debit − credit; bitiş gününe kadarki hareketlerden. */
  closing: cents,
  /** Dönemde düzenlenen ve iptal edilmemiş satış faturaları (KDV dahil). */
  sales: nonNegative,
  salesCount: nonNegative,
  purchases: nonNegative,
  purchaseCount: nonNegative,
  /** Dönem içi tahsilat (faturaya bağlı olan ve olmayan). */
  collections: nonNegative,
  payments: nonNegative
})

export const partySummaryReportSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  /** Dönem başı veya sonu bakiyesi sıfırdan farklı ya da dönemde hareketi olan cariler. */
  rows: z.array(partySummaryRowSchema),
  totals: partySummaryRowSchema.pick({
    opening: true,
    debit: true,
    credit: true,
    closing: true,
    sales: true,
    salesCount: true,
    purchases: true,
    purchaseCount: true,
    collections: true,
    payments: true
  })
})

export type PartySummaryRequest = z.output<typeof partySummaryRequestSchema>
export type PartySummaryRow = z.output<typeof partySummaryRowSchema>
export type PartySummaryReport = z.output<typeof partySummaryReportSchema>
