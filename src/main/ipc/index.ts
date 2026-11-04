import type Database from 'better-sqlite3'
import { ipcMain } from 'electron'
import { APP_INFO } from '@shared/constants/app'
import type { IpcChannel } from '@shared/ipc/contract'
import { getLogger } from '../logging'
import { SettingService } from '../services/setting-service'
import { createIpcHandler, type IpcHandlerFn } from './handler'

/** Kanalı `ipcMain.handle` ile kaydeder; her çağrı Zod ile doğrulanır. */
export function handleIpc<C extends IpcChannel>(channel: C, handler: IpcHandlerFn<C>): void {
  const run = createIpcHandler(channel, handler, getLogger('ipc'))
  ipcMain.handle(channel, (_event, payload: unknown) => run(payload))
}

/** IPC -> servis -> repository zincirini kurar; servisler bağlantıyı parametre olarak alır. */
export function registerIpcHandlers(db: Database.Database): void {
  const settings = new SettingService(db)

  handleIpc('app:get-info', () => APP_INFO)
  handleIpc('app:ping', ({ message }) => ({ message, receivedAt: new Date().toISOString() }))
  handleIpc('setting:get', (request) => settings.get(request))
  handleIpc('setting:set', (request) => settings.set(request))
}
