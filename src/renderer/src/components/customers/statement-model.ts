import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import type { IpcResult } from '@shared/types/ipc'

export const STATEMENT_PAGE_SIZE = 20

export type StatementState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: InvoiceListItem[]; total: number }

interface StatementApi {
  list: (request: IpcRequest<'invoice:list'>) => Promise<IpcResult<IpcResponse<'invoice:list'>>>
}

export const STATEMENT_LOAD_ERROR = 'Cari hareketleri yüklenemedi'

/** Carinin faturalarını ekstre satırı olarak yükler; özel durum hata durumudur. */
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

export interface StatementAmounts {
  /** Borç: müşteriye kesilen satış faturası tutarı. */
  debit: number
  /** Alacak: tedarikçiden gelen alış faturası tutarı. */
  credit: number
}

/** Satış faturası borç, alış faturası alacak yazar; iptal edilen fatura bakiyeyi etkilemez. */
export function statementAmounts(
  invoice: Pick<InvoiceListItem, 'type' | 'status' | 'grandTotal'>
): StatementAmounts {
  if (invoice.status !== 'ISSUED') return { debit: 0, credit: 0 }
  return invoice.type === 'SALES'
    ? { debit: invoice.grandTotal, credit: 0 }
    : { debit: 0, credit: invoice.grandTotal }
}
