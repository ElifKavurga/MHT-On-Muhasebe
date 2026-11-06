import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { cashMovementInputSchema } from '@shared/schemas/cash-movement'
import type { CashAccountRecord } from '@shared/types/cash-account'
import type { IpcResult } from '@shared/types/ipc'
import { tryParseTLToCents } from '@shared/utils/currency'

export type CollectionPaymentKind = 'COLLECTION' | 'PAYMENT'

export interface CollectionPaymentValues {
  cashAccountId: number | null
  amount: string
  description: string
}

export type CollectionPaymentField = keyof CollectionPaymentValues

export const INITIAL_VALUES: CollectionPaymentValues = {
  cashAccountId: null,
  amount: '',
  description: ''
}

export function modalTitle(kind: CollectionPaymentKind, partyName: string): string {
  return `${kind === 'COLLECTION' ? 'Tahsilat al' : 'Ödeme yap'}: ${partyName}`
}

export function successNotice(kind: CollectionPaymentKind): string {
  return kind === 'COLLECTION' ? 'Tahsilat kaydedildi' : 'Ödeme kaydedildi'
}

export function amountLabel(kind: CollectionPaymentKind): string {
  return kind === 'COLLECTION' ? 'Tahsil edilen tutar' : 'Ödenen tutar'
}

export type ConvertResult =
  | { ok: true; input: IpcRequest<'cash-movement:create-collection'> }
  | { ok: false; fieldErrors: Partial<Record<CollectionPaymentField, string>> }

/** Form değerlerini (TL metni) kuruşa çevirip şemayla doğrular; hatalar alan adıyla döner. */
export function convertValues(
  accountPartyId: number,
  values: CollectionPaymentValues
): ConvertResult {
  const fieldErrors: Partial<Record<CollectionPaymentField, string>> = {}
  if (values.cashAccountId === null) fieldErrors.cashAccountId = 'Kasa veya banka hesabı seçin'
  const cents = values.amount.trim() === '' ? null : tryParseTLToCents(values.amount.trim())
  if (cents === null) {
    fieldErrors.amount =
      values.amount.trim() === '' ? 'Tutarı girin' : 'Tutar geçerli değil. Örnek: 1.250,50'
  }
  if (cents === null || values.cashAccountId === null) return { ok: false, fieldErrors }

  const parsed = cashMovementInputSchema.safeParse({
    accountPartyId,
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
): Partial<Record<CollectionPaymentField, string>> {
  const out: Partial<Record<CollectionPaymentField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const message = messages[0]
    if (message === undefined) continue
    if (key === 'amount' || key === 'cashAccountId' || key === 'description') out[key] = message
  }
  return out
}

export type AccountOptionsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; accounts: CashAccountRecord[] }

interface AccountsApi {
  list: (
    request: IpcRequest<'cash-account:list'>
  ) => Promise<IpcResult<IpcResponse<'cash-account:list'>>>
}

export const ACCOUNTS_LOAD_ERROR = 'Kasa ve banka hesapları yüklenemedi'

/** Seçilebilir (aktif) kasa/banka hesaplarını yükler. */
export async function loadAccountOptions(api: AccountsApi): Promise<AccountOptionsState> {
  try {
    const result = await api.list({ isActive: true, page: 1, pageSize: 200 })
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.items.length === 0) return { status: 'empty' }
    return { status: 'ready', accounts: result.data.items }
  } catch {
    return { status: 'error', message: ACCOUNTS_LOAD_ERROR }
  }
}
