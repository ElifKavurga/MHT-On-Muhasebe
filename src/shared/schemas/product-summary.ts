import { z } from 'zod'
import { PARTY_STATUS_FILTERS } from './party-summary'
import { dateOnly } from './report'

/**
 * Ürün özet raporu (FR-49): seçilen dönemde ürün bazında stok hareketi ile satış/alış miktarı ve
 * tutarı. Stok miktarları adet (tam sayı), tutarlar kuruştur. Maliyet ve brüt kâr (S7-A5.2): satılan malın
 * ağırlıklı ortalama maliyeti (FR-18); maliyeti kayıtlı olmayan eski satışlar kâra girmez. Ürünler henüz depo/kategori kartlarına bağlı olmadığı
 * için o süzgeçler yoktur.
 */

export const productSummaryRequestSchema = z
  .strictObject({
    startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı'),
    endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı'),
    status: z.enum(PARTY_STATUS_FILTERS).default('all')
  })
  .refine((v) => v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

const qty = z.number().int()
const nonNegative = z.number().int().nonnegative()

export const productSummaryRowSchema = z.object({
  productId: z.number().int(),
  code: z.string().nullable(),
  name: z.string(),
  unit: z.string(),
  isActive: z.boolean(),
  /** Dönem başından önceki stok hareketlerinin toplamı (eksi olabilir). */
  openingStock: qty,
  /** Dönem içi stok girişleri (alış, satış iptali, sayım fazlası). */
  stockIn: nonNegative,
  /** Dönem içi stok çıkışları (satış, alış iptali, sayım eksiği). */
  stockOut: nonNegative,
  /** openingStock + stockIn − stockOut; bitiş gününe kadarki hareketlerden. */
  closingStock: qty,
  criticalLevel: nonNegative,
  /** Dönem sonunda kritik: seviye > 0 ve stok ≤ seviye, ya da stok eksi (ana sayfadaki kural). */
  isCritical: z.boolean(),
  /** Dönemde düzenlenip iptal edilmemiş satış faturalarındaki miktar ve KDV hariç tutar. */
  salesQty: nonNegative,
  salesNet: nonNegative,
  purchaseQty: nonNegative,
  purchaseNet: nonNegative,
  /** Maliyeti kayıtlı satışlar: KDV hariç net satış, satılan mal maliyeti, brüt kâr (net − maliyet). */
  costKnownNet: z.number().int(),
  cost: z.number().int(),
  grossProfit: z.number().int(),
  /** Maliyeti kayıtlı olmayan eski satışların KDV hariç tutarı (kâra girmez). */
  unknownCostNet: z.number().int()
})

export const productSummaryReportSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
  /** Dönem başı stoku sıfırdan farklı ya da dönemde hareketi olan ürünler. */
  rows: z.array(productSummaryRowSchema),
  totals: z.object({
    salesNet: nonNegative,
    purchaseNet: nonNegative,
    cost: z.number().int(),
    grossProfit: z.number().int(),
    unknownCostNet: z.number().int(),
    criticalCount: nonNegative
  })
})

export type ProductSummaryRequest = z.output<typeof productSummaryRequestSchema>
export type ProductSummaryRow = z.output<typeof productSummaryRowSchema>
export type ProductSummaryReport = z.output<typeof productSummaryReportSchema>

/** Ana sayfadaki kritik stok kuralı: seviye tanımlıysa stok ≤ seviye, ya da stok eksi. */
export function isCriticalStock(stock: number, criticalLevel: number): boolean {
  return (criticalLevel > 0 && stock <= criticalLevel) || stock < 0
}
