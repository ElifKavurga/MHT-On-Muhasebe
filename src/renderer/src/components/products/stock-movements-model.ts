import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { StockMovementItem } from '@shared/schemas/stock-movement'
import type { IpcResult } from '@shared/types/ipc'
import type { StockMovementType } from '@shared/types/invoice'

export const MOVEMENT_PAGE_SIZE = 20

export const MOVEMENT_TYPE_TAG: Record<StockMovementType, { text: string; color: string }> = {
  IN: { text: 'Giriş', color: 'blue' },
  OUT: { text: 'Çıkış', color: 'default' }
}

export type MovementState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; items: StockMovementItem[]; total: number }

interface MovementApi {
  list: (
    request: IpcRequest<'stock-movement:list'>
  ) => Promise<IpcResult<IpcResponse<'stock-movement:list'>>>
}

export const MOVEMENT_LOAD_ERROR = 'Stok hareketleri yüklenemedi'

/** Bir ürünün hareket geçmişini ekran durumuna çevirir; özel durum hata durumudur. */
export async function loadProductMovements(
  api: MovementApi,
  productId: number,
  page: number,
  pageSize: number = MOVEMENT_PAGE_SIZE
): Promise<MovementState> {
  try {
    const result = await api.list({ productId, page, pageSize })
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty' }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: MOVEMENT_LOAD_ERROR }
  }
}

/** Girişte artı, çıkışta eksi işaretli miktar: "+5", "-2". */
export function signedQuantity(movement: Pick<StockMovementItem, 'type' | 'quantity'>): string {
  return `${movement.type === 'IN' ? '+' : '-'}${String(movement.quantity)}`
}

/** Fatura bağlantısı yoksa (ör. elle düzeltme) tire gösterilir. */
export function movementSource(movement: Pick<StockMovementItem, 'invoiceNumber'>): string {
  return movement.invoiceNumber ?? '—'
}
