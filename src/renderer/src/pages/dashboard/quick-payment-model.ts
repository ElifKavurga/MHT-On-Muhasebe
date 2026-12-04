import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { AccountPartyRecord } from '@shared/types/account-party'
import type { IpcResult } from '@shared/types/ipc'

/** Listede bir seferde gösterilen cari sayısı; daha fazlası arayarak bulunur. */
export const PARTY_OPTION_LIMIT = 50

export const PARTY_LOAD_ERROR = 'Cariler yüklenemedi. Tekrar deneyin.'
export const PARTY_REQUIRED = 'Cari seçin'

export type PartyOptionsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; parties: AccountPartyRecord[]; total: number }

interface PartyApi {
  list: (
    request: IpcRequest<'account-party:list'>
  ) => Promise<IpcResult<IpcResponse<'account-party:list'>>>
}

/** Tahsilat/ödeme için aktif cariler; arama sunucuda yapılır. */
export async function loadPartyOptions(api: PartyApi, search: string): Promise<PartyOptionsState> {
  const term = search.trim()
  try {
    const result = await api.list({
      ...(term ? { search: term } : {}),
      isActive: true,
      page: 1,
      pageSize: PARTY_OPTION_LIMIT
    })
    if (!result.ok) return { status: 'error', message: result.message }
    return { status: 'ready', parties: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: PARTY_LOAD_ERROR }
  }
}
