import { ALLOW_NEGATIVE_STOCK_KEY, isNegativeStockAllowed } from '@shared/constants/settings'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export const NEGATIVE_STOCK_LOAD_ERROR = 'Stok ayarı yüklenemedi'
export const NEGATIVE_STOCK_SAVE_ERROR = 'Stok ayarı kaydedilemedi. Tekrar deneyin.'

export function negativeStockSavedMessage(allowed: boolean): string {
  return allowed ? 'Negatif stoka izin verildi' : 'Negatif stok engellendi'
}

export const NEGATIVE_STOCK_HELP =
  'Kapalıyken stoğu yetmeyen satış faturası kaydedilmez. Açıkken satış kaydedilir, stok eksiye düşer ve denetim kaydına işlenir.'

export type NegativeStockState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; allowed: boolean }

interface SettingApi {
  get: (request: IpcRequest<'setting:get'>) => Promise<IpcResult<IpcResponse<'setting:get'>>>
  set: (request: IpcRequest<'setting:set'>) => Promise<IpcResult<IpcResponse<'setting:set'>>>
}

/** Kayıtlı ayarı okur; kayıt yoksa varsayılan olarak engellidir. */
export async function loadNegativeStock(api: SettingApi): Promise<NegativeStockState> {
  try {
    const result = await api.get({ key: ALLOW_NEGATIVE_STOCK_KEY })
    if (!result.ok) return { status: 'error', message: result.message }
    return { status: 'ready', allowed: isNegativeStockAllowed(result.data.value) }
  } catch {
    return { status: 'error', message: NEGATIVE_STOCK_LOAD_ERROR }
  }
}

export type SaveNegativeStockResult =
  { ok: true; allowed: boolean; notice: string } | { ok: false; message: string }

/** Ayarı kaydeder; sunucunun döndürdüğü değer geçerli kabul edilir. */
export async function saveNegativeStock(
  api: SettingApi,
  allowed: boolean
): Promise<SaveNegativeStockResult> {
  try {
    const result = await api.set({ key: ALLOW_NEGATIVE_STOCK_KEY, value: allowed ? '1' : '0' })
    if (!result.ok) return { ok: false, message: result.message }
    const saved = isNegativeStockAllowed(result.data.value)
    return { ok: true, allowed: saved, notice: negativeStockSavedMessage(saved) }
  } catch {
    return { ok: false, message: NEGATIVE_STOCK_SAVE_ERROR }
  }
}
