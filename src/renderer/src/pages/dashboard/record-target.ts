import type { RecentActivity } from '@shared/schemas/dashboard'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import type { AccountPartyRecord } from '@shared/types/account-party'
import type { CashAccountRecord } from '@shared/types/cash-account'
import type { IpcResult } from '@shared/types/ipc'
import type { ProductRecord } from '@shared/types/product'

/**
 * Ana sayfa bloklarından ilgili kayda gitme. Uygulamada sayfa + kayıt adresi olmadığı için kayıt,
 * kendi sayfasının kullandığı ayrıntı penceresiyle ana sayfanın üzerinde açılır.
 */

export type RecordTarget =
  | { kind: 'invoice'; id: number }
  | { kind: 'party'; id: number }
  | { kind: 'account'; id: number }
  | { kind: 'product'; id: number }

export type OpenedRecord =
  | { kind: 'invoice'; record: InvoiceDetail }
  | { kind: 'party'; record: AccountPartyRecord }
  | { kind: 'account'; record: CashAccountRecord }
  | { kind: 'product'; record: ProductRecord }

/** Son işlem satırının açacağı kayıt: fatura; nakit hareketinde cari, carisi yoksa hesap. */
export function activityTarget(a: RecentActivity): RecordTarget | null {
  if (a.invoiceId !== null) return { kind: 'invoice', id: a.invoiceId }
  if (a.accountPartyId !== null) return { kind: 'party', id: a.accountPartyId }
  if (a.cashAccountId !== null) return { kind: 'account', id: a.cashAccountId }
  return null
}

type GetById<T> = (request: { id: number }) => Promise<IpcResult<T>>

export interface RecordApi {
  invoice: { getById: GetById<InvoiceDetail> }
  accountParty: { getById: GetById<AccountPartyRecord> }
  cashAccount: { getById: GetById<CashAccountRecord> }
  product: { getById: GetById<ProductRecord> }
}

export const RECORD_LOAD_FAILED_MESSAGE = 'Kayıt açılamadı. Tekrar deneyin.'

export type OpenOutcome = { ok: true; opened: OpenedRecord } | { ok: false; message: string }

async function fetchRecord<T>(
  call: () => Promise<IpcResult<T>>,
  wrap: (record: T) => OpenedRecord
): Promise<OpenOutcome> {
  try {
    const result = await call()
    return result.ok
      ? { ok: true, opened: wrap(result.data) }
      : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: RECORD_LOAD_FAILED_MESSAGE }
  }
}

/** Hedef kaydı yükler; bulunamazsa veya hata olursa sunucunun mesajıyla döner. */
export function openRecord(api: RecordApi, target: RecordTarget): Promise<OpenOutcome> {
  const request = { id: target.id }
  switch (target.kind) {
    case 'invoice':
      return fetchRecord(
        () => api.invoice.getById(request),
        (record) => ({ kind: 'invoice', record })
      )
    case 'party':
      return fetchRecord(
        () => api.accountParty.getById(request),
        (record) => ({ kind: 'party', record })
      )
    case 'account':
      return fetchRecord(
        () => api.cashAccount.getById(request),
        (record) => ({ kind: 'account', record })
      )
    case 'product':
      return fetchRecord(
        () => api.product.getById(request),
        (record) => ({ kind: 'product', record })
      )
  }
}
