import type { InvoiceDetail } from '@shared/schemas/invoice'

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

export function detailTitle(invoice: Pick<InvoiceDetail, 'invoiceNumber'>): string {
  return `Fatura ${invoice.invoiceNumber ?? 'numarasız'}`
}

export const DETAIL_LOAD_FAILED_MESSAGE = 'Fatura ayrıntısı yüklenemedi. Tekrar deneyin.'

/** Boş açıklama ve vade için gösterilecek metin. */
export function orDash(value: string | null): string {
  return value && value !== '' ? value : '—'
}

interface DetailApi {
  getById: (request: {
    id: number
  }) => Promise<{ ok: true; data: InvoiceDetail } | { ok: false; message: string }>
}

export type DetailOutcome = { ok: true; invoice: InvoiceDetail } | { ok: false; message: string }

/** Ayrıntı isteğini sonuç nesnesine çevirir; özel durum genel bir hata mesajına dönüşür. */
export async function loadInvoiceDetail(api: DetailApi, id: number): Promise<DetailOutcome> {
  try {
    const result = await api.getById({ id })
    return result.ok ? { ok: true, invoice: result.data } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: DETAIL_LOAD_FAILED_MESSAGE }
  }
}
