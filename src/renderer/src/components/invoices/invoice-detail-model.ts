import type { InvoiceDetail } from '@shared/schemas/invoice'

// Döküm hesapları fatura çıktısıyla (main) ortaktır; ekran ve kâğıt aynı sonucu verir.
export {
  type DiscountBreakdown,
  discountBreakdown,
  type VatBreakdownRow,
  vatBreakdown
} from '@shared/utils/invoice-breakdown'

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
