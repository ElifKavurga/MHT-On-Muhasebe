import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AccountMovementItem } from '@shared/schemas/account-movement'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'

export const STATEMENT_PAGE_SIZE = 20

export type StatementState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: AccountMovementItem[]; total: number }

interface StatementApi {
  list: (
    request: IpcRequest<'account-movement:list'>
  ) => Promise<IpcResult<IpcResponse<'account-movement:list'>>>
}

export const STATEMENT_LOAD_ERROR = 'Cari hareketleri yüklenemedi'

/** Carinin ekstresini (gerçek borç/alacak hareketleri) yükler; özel durum hata durumudur. */
export async function loadStatement(
  api: StatementApi,
  accountPartyId: number,
  page: number,
  pageSize: number = STATEMENT_PAGE_SIZE
): Promise<StatementState> {
  try {
    const result = await api.list({ accountPartyId, page, pageSize })
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty' }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: STATEMENT_LOAD_ERROR }
  }
}

/** Sıfır tutar tirelenir; ekstre sütunları okunaklı kalır. */
export function amountText(cents: number): string {
  return cents === 0 ? '—' : formatTL(cents)
}

// Bakiye metni ekstre çıktısıyla (main) ortaktır.
export { balanceText } from '@shared/utils/balance-text'

/** Fatura bağlantısı yoksa (ör. tahsilat) tire gösterilir. */
export function statementInvoice(movement: Pick<AccountMovementItem, 'invoiceNumber'>): string {
  return movement.invoiceNumber ?? '—'
}
