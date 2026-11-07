import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { invoicePaymentInputSchema } from '@shared/schemas/invoice-payment'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL, tryParseTLToCents } from '@shared/utils/currency'

type PayableInvoice = Pick<InvoiceDetail, 'type' | 'status' | 'grandTotal' | 'remainingAmount'>

export type PaymentStatusKey = 'PAID' | 'PARTIAL' | 'UNPAID'

export interface PaymentStatus {
  key: PaymentStatusKey
  text: string
  /** Etiket her zaman renk + metin taşır. */
  color: string
}

const PAYMENT_STATUS: Record<PaymentStatusKey, PaymentStatus> = {
  PAID: { key: 'PAID', text: 'Ödendi', color: 'success' },
  PARTIAL: { key: 'PARTIAL', text: 'Kısmi ödendi', color: 'gold' },
  UNPAID: { key: 'UNPAID', text: 'Ödenmedi', color: 'default' }
}

/** Tahsil edilen veya ödenen toplam: fatura toplamı - kalan tutar. Onaylı olmayan faturada `null`. */
export function paidTotal(invoice: PayableInvoice): number | null {
  if (invoice.status !== 'ISSUED' || invoice.remainingAmount === null) return null
  return invoice.grandTotal - invoice.remainingAmount
}

/**
 * Ödeme durumu rozeti: kalan 0 ise Ödendi, kalan var ve ödeme yapılmışsa Kısmi ödendi,
 * hiç ödeme yoksa Ödenmedi. Taslak ve iptal edilmiş faturada rozet yoktur.
 */
export function paymentStatus(invoice: PayableInvoice): PaymentStatus | null {
  const paid = paidTotal(invoice)
  if (paid === null || invoice.remainingAmount === null) return null
  if (invoice.remainingAmount === 0) return PAYMENT_STATUS.PAID
  return paid > 0 ? PAYMENT_STATUS.PARTIAL : PAYMENT_STATUS.UNPAID
}

/** Ödeme yalnızca kalan tutarı olan onaylı faturaya girilir. */
export function canTakePayment(invoice: PayableInvoice): boolean {
  return invoice.status === 'ISSUED' && (invoice.remainingAmount ?? 0) > 0
}

export function actionLabel(type: InvoiceDetail['type']): string {
  return type === 'SALES' ? 'Tahsilat al' : 'Ödeme yap'
}

export function amountLabel(type: InvoiceDetail['type']): string {
  return type === 'SALES' ? 'Tahsil edilen tutar' : 'Ödenen tutar'
}

export function formTitle(type: InvoiceDetail['type'], invoiceNumber: string | null): string {
  return `${actionLabel(type)}: ${invoiceNumber ?? 'numarasız fatura'}`
}

export function successNotice(type: InvoiceDetail['type']): string {
  return type === 'SALES' ? 'Tahsilat kaydedildi' : 'Ödeme kaydedildi'
}

export interface PaymentFormValues {
  cashAccountId: number | null
  amount: string
  description: string
}

export type PaymentFormField = keyof PaymentFormValues

/** Varsayılan tutar kalan bakiyedir ("1.234,50" biçiminde, ₺ simgesiz). */
export function initialValues(remainingAmount: number): PaymentFormValues {
  return {
    cashAccountId: null,
    amount: formatTL(remainingAmount, { symbol: false }),
    description: ''
  }
}

export type PaymentConvertResult =
  | { ok: true; input: IpcRequest<'invoice-payment:create'> }
  | { ok: false; fieldErrors: Partial<Record<PaymentFormField, string>> }

/**
 * Form değerlerini (TL metni) kuruşa çevirip doğrular. Kalan bakiyeyi aşan tutar `amount` alanında
 * hata olur; sunucu aynı kuralı ayrıca uygular.
 */
export function convertValues(
  invoiceId: number,
  remainingAmount: number,
  values: PaymentFormValues
): PaymentConvertResult {
  const fieldErrors: Partial<Record<PaymentFormField, string>> = {}
  if (values.cashAccountId === null) fieldErrors.cashAccountId = 'Kasa veya banka hesabı seçin'
  const text = values.amount.trim()
  const cents = text === '' ? null : tryParseTLToCents(text)
  if (cents === null) {
    fieldErrors.amount = text === '' ? 'Tutarı girin' : 'Tutar geçerli değil. Örnek: 1.250,50'
  } else if (cents <= 0) {
    fieldErrors.amount = 'Tutar sıfırdan büyük olmalı'
  } else if (cents > remainingAmount) {
    fieldErrors.amount = `Tutar kalan bakiyeyi aşamaz. En fazla ${formatTL(remainingAmount)} girilebilir`
  }
  if (cents === null || values.cashAccountId === null || fieldErrors.amount) {
    return { ok: false, fieldErrors }
  }

  const parsed = invoicePaymentInputSchema.safeParse({
    invoiceId,
    cashAccountId: values.cashAccountId,
    amount: cents,
    description: values.description
  })
  if (parsed.success) return { ok: true, input: parsed.data }
  for (const issue of parsed.error.issues) {
    const key = issue.path[0]
    if (key === 'amount' || key === 'cashAccountId' || key === 'description') {
      fieldErrors[key] ??= issue.message
    }
  }
  return { ok: false, fieldErrors }
}

/** Sunucu alan hatalarını formdaki alanlara eşler. */
export function serverFieldErrors(
  fieldErrors: Record<string, string[]> | undefined
): Partial<Record<PaymentFormField, string>> {
  const out: Partial<Record<PaymentFormField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const message = messages[0]
    if (message === undefined) continue
    if (key === 'amount' || key === 'cashAccountId' || key === 'description') out[key] = message
  }
  return out
}

export type PaymentsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: IpcResponse<'invoice-payment:list-by-invoice'>['items'] }

interface PaymentsApi {
  listByInvoice: (
    request: IpcRequest<'invoice-payment:list-by-invoice'>
  ) => Promise<IpcResult<IpcResponse<'invoice-payment:list-by-invoice'>>>
}

export const PAYMENTS_LOAD_ERROR = 'Ödemeler yüklenemedi'

/** Faturaya bağlı ödemeleri yükler; özel durum veya başarısız yanıt hata durumudur. */
export async function loadPayments(api: PaymentsApi, invoiceId: number): Promise<PaymentsState> {
  try {
    const result = await api.listByInvoice({ invoiceId })
    if (!result.ok) return { status: 'error', message: result.message }
    return result.data.items.length === 0
      ? { status: 'empty' }
      : { status: 'ready', items: result.data.items }
  } catch {
    return { status: 'error', message: PAYMENTS_LOAD_ERROR }
  }
}
