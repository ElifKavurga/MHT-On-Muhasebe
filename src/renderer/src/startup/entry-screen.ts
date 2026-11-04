import type { IpcResponse } from '@shared/ipc/contract'
import type { SessionInfo } from '@shared/schemas/auth'
import type { IpcResult } from '@shared/types/ipc'

export type EntryState =
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; isSetupComplete: boolean; session: SessionInfo | null }

export type EntryScreen = 'loading' | 'error' | 'setup' | 'login' | 'main'

/**
 * Açılışta okunan yanıtları tek bir duruma çevirir. Kurulum tamamsa oturum durumu da
 * gereklidir; eksik veya başarısız yanıt hata durumudur.
 */
export function toEntryState(
  setup: IpcResult<IpcResponse<'auth:check-setup-status'>>,
  auth: IpcResult<IpcResponse<'auth:get-status'>> | null
): EntryState {
  if (!setup.ok) return { phase: 'error' }
  if (!setup.data.isSetupComplete) return { phase: 'ready', isSetupComplete: false, session: null }
  if (!auth?.ok) return { phase: 'error' }
  return { phase: 'ready', isSetupComplete: true, session: auth.data.session }
}

/** Kullanıcı yoksa kurulum, oturum yoksa giriş, oturum varsa ana uygulama gösterilir. */
export function resolveEntryScreen(state: EntryState): EntryScreen {
  if (state.phase !== 'ready') return state.phase
  if (!state.isSetupComplete) return 'setup'
  return state.session ? 'main' : 'login'
}
