import { ipcRenderer } from 'electron'
import type { IpcChannel, IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { Api } from '@shared/types/api'
import type { IpcResult } from '@shared/types/ipc'

function invoke<C extends IpcChannel>(
  channel: C,
  request?: IpcRequest<C>
): Promise<IpcResult<IpcResponse<C>>> {
  return ipcRenderer.invoke(channel, request) as Promise<IpcResult<IpcResponse<C>>>
}

export const api: Api = Object.freeze({
  app: Object.freeze({
    getInfo: () => invoke('app:get-info'),
    ping: (request: IpcRequest<'app:ping'>) => invoke('app:ping', request)
  }),
  setting: Object.freeze({
    get: (request: IpcRequest<'setting:get'>) => invoke('setting:get', request),
    set: (request: IpcRequest<'setting:set'>) => invoke('setting:set', request)
  })
})
