import type { InvoiceDetail } from '../schemas/invoice'

export interface VatBreakdownRow {
  rate: number
  /** O orandaki kalemlerin KDV hariç toplamı. */
  base: number
  vat: number
}

/** KDV dökümü: oran bazında matrah ve KDV; oranlar küçükten büyüğe sıralanır. */
export function vatBreakdown(items: InvoiceDetail['items']): VatBreakdownRow[] {
  const byRate = new Map<number, VatBreakdownRow>()
  for (const item of items) {
    const row = byRate.get(item.vatRate) ?? { rate: item.vatRate, base: 0, vat: 0 }
    row.base += item.lineTotal - item.vatAmount
    row.vat += item.vatAmount
    byRate.set(item.vatRate, row)
  }
  return [...byRate.values()].sort((a, b) => a.rate - b.rate)
}

export interface DiscountBreakdown {
  /** İskontosuz, KDV hariç tutar. */
  gross: number
  itemDiscount: number
  generalDiscount: number
  total: number
}

/** İskonto dökümü: kalem iskontoları toplamı, genel iskonto ve iskontosuz tutar. */
export function discountBreakdown(
  invoice: Pick<InvoiceDetail, 'items' | 'subtotal' | 'discountTotal'>
): DiscountBreakdown {
  const itemDiscount = invoice.items.reduce((sum, i) => sum + i.discountAmount, 0)
  const total = itemDiscount + invoice.discountTotal
  return {
    gross: invoice.subtotal + total,
    itemDiscount,
    generalDiscount: invoice.discountTotal,
    total
  }
}
