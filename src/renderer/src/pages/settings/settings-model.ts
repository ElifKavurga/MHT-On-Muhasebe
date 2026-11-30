import type { IpcResponse } from '@shared/ipc/contract'
import type { CompanyInfo } from '@shared/schemas/company'
import type { IpcResult } from '@shared/types/ipc'

export type SettingsTabKey = 'company' | 'security' | 'stock' | 'backup' | 'audit'

export const SETTINGS_TABS: readonly { key: SettingsTabKey; label: string }[] = [
  { key: 'company', label: 'Firma bilgileri' },
  { key: 'security', label: 'Güvenlik' },
  { key: 'stock', label: 'Stok' },
  { key: 'backup', label: 'Yedekleme' },
  { key: 'audit', label: 'Denetim kayıtları' }
]

export function isSettingsTabKey(value: string): value is SettingsTabKey {
  return SETTINGS_TABS.some((t) => t.key === value)
}

export const DEFAULT_SETTINGS_TAB: SettingsTabKey = 'company'

export const COMPANY_SAVED_MESSAGE = 'Firma bilgileri kaydedildi'
export const COMPANY_LOAD_ERROR = 'Firma bilgileri yüklenemedi'

export type CompanyLoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; info: CompanyInfo }

interface CompanyApi {
  get: () => Promise<IpcResult<IpcResponse<'company:get'>>>
}

/** Kayıtlı firma bilgisini okur; başarısız yanıt veya istisna hata durumudur. */
export async function loadCompanyInfo(api: CompanyApi): Promise<CompanyLoadState> {
  try {
    const result = await api.get()
    if (!result.ok) return { status: 'error', message: result.message }
    return { status: 'ready', info: result.data }
  } catch {
    return { status: 'error', message: COMPANY_LOAD_ERROR }
  }
}
