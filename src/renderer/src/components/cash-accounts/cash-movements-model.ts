import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { CashMovementItem } from '@shared/schemas/cash-movement'
import type { IpcResult } from '@shared/types/ipc'

export const CASH_MOVEMENTS_PAGE_SIZE = 20
export const CASH_MOVEMENTS_LOAD_ERROR = 'Kasa/banka hareketleri yüklenemedi'

export type CashMovementsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: CashMovementItem[]; total: number }

interface CashMovementsApi {
  list: (
    request: IpcRequest<'cash-movement:list'>
  ) => Promise<IpcResult<IpcResponse<'cash-movement:list'>>>
}

/** Hesabın giriş/çıkış hareketlerini yükler; özel durum hata durumudur. */
export async function loadCashMovements(
  api: CashMovementsApi,
  cashAccountId: number,
  page: number,
  pageSize: number = CASH_MOVEMENTS_PAGE_SIZE
): Promise<CashMovementsState> {
  try {
    const result = await api.list({ cashAccountId, page, pageSize })
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty' }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: CASH_MOVEMENTS_LOAD_ERROR }
  }
}

/** Yönün dışındaki sütun tirelenir: giriş sütununda çıkış, çıkış sütununda giriş gösterilmez. */
export function directionAmount(
  movement: Pick<CashMovementItem, 'type' | 'amount'>,
  column: 'IN' | 'OUT'
): number | null {
  return movement.type === column ? movement.amount : null
}
