import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AccountPartyDetail, OpenInvoice } from '@shared/schemas/account-movement'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'

export type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; detail: AccountPartyDetail }

interface DetailApi {
  getDetail: (
    request: IpcRequest<'account-party:get-detail'>
  ) => Promise<IpcResult<IpcResponse<'account-party:get-detail'>>>
}

export const DETAIL_LOAD_ERROR = 'Cari detayı yüklenemedi'

/** Cari detayını yükler; özel durum veya başarısız yanıt hata durumudur. */
export async function loadPartyDetail(
  api: DetailApi,
  accountPartyId: number
): Promise<DetailState> {
  try {
    const result = await api.getDetail({ accountPartyId })
    return result.ok
      ? { status: 'ready', detail: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: DETAIL_LOAD_ERROR }
  }
}

export interface BalanceTag {
  text: string
  /** Etiket her zaman renk + metin taşır. */
  color: string
}

/**
 * Net bakiye etiketi: pozitif değer cari bize borçlu (borç), negatif değer biz cariye borçluyuz
 * (alacak). Sıfır bakiye ayrı gösterilir.
 */
export function balanceTag(netBalance: number): BalanceTag {
  if (netBalance === 0) return { text: 'Bakiye yok', color: 'default' }
  return netBalance > 0
    ? { text: `${formatTL(netBalance)} borç`, color: 'processing' }
    : { text: `${formatTL(-netBalance)} alacak`, color: 'warning' }
}

/** Kredi limiti tanımlıysa (0 = limitsiz) ve cari borcu limiti aşıyorsa `true`. */
export function creditLimitExceeded(creditLimit: number, netBalance: number): boolean {
  return creditLimit > 0 && netBalance > creditLimit
}

export function creditLimitText(creditLimit: number): string {
  return creditLimit === 0 ? 'Limitsiz' : formatTL(creditLimit)
}

export interface InvoiceBadge {
  text: string
  color: string
}

const PAYMENT_BADGE: Record<OpenInvoice['paymentStatus'], InvoiceBadge> = {
  UNPAID: { text: 'Ödenmedi', color: 'default' },
  PARTIAL: { text: 'Kısmi ödendi', color: 'gold' }
}

export function paymentBadge(invoice: Pick<OpenInvoice, 'paymentStatus'>): InvoiceBadge {
  return PAYMENT_BADGE[invoice.paymentStatus]
}

/** Vadesi `today` (YYYY-AA-GG) gününden önce olan açık fatura gecikmiştir; vade yoksa gecikme yoktur. */
export function isOverdue(invoice: Pick<OpenInvoice, 'dueDate'>, today: string): boolean {
  return invoice.dueDate !== null && invoice.dueDate < today
}

export const OVERDUE_BADGE: InvoiceBadge = { text: 'Vadesi geçti', color: 'error' }

/** Açık faturaların kalan tutarları toplamı; satış ve alış ayrı ayrı. */
export function openTotals(invoices: readonly OpenInvoice[]): { sales: number; purchase: number } {
  let sales = 0
  let purchase = 0
  for (const inv of invoices) {
    if (inv.type === 'SALES') sales += inv.remainingAmount
    else purchase += inv.remainingAmount
  }
  return { sales, purchase }
}

export function orDash(value: string | null): string {
  return value && value !== '' ? value : '—'
}

/** Vergi no ve vergi dairesi tek metinde; ikisi de yoksa tire. */
export function taxText(party: { taxNumber: string | null; taxOffice: string | null }): string {
  const parts = [party.taxNumber, party.taxOffice].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

/** Telefon ve e-posta tek metinde; ikisi de yoksa tire. */
export function contactDetailText(party: { phone: string | null; email: string | null }): string {
  const parts = [party.phone, party.email].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : '—'
}
