import type Database from 'better-sqlite3'
import { ipcMain } from 'electron'
import { APP_INFO } from '@shared/constants/app'
import type { IpcChannel } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { getLogger } from '../logging'
import { AccountPartyService } from '../services/account-party-service'
import { AuthService } from '../services/auth-service'
import { CashAccountService } from '../services/cash-account-service'
import { ProductService } from '../services/product-service'
import { SettingService } from '../services/setting-service'
import { SetupService } from '../services/setup-service'
import { createIpcHandler, type IpcHandlerFn } from './handler'

/** Kanalı `ipcMain.handle` ile kaydeder; her çağrı Zod ile doğrulanır. */
export function handleIpc<C extends IpcChannel>(channel: C, handler: IpcHandlerFn<C>): void {
  const run = createIpcHandler(channel, handler, getLogger('ipc'))
  ipcMain.handle(channel, (_event, payload: unknown) => run(payload))
}

/** IPC -> servis -> repository zincirini kurar; servisler bağlantıyı parametre olarak alır. */
export function registerIpcHandlers(db: Database.Database): void {
  const settings = new SettingService(db)
  const setup = new SetupService(db)
  const session = new SessionStore()
  const auth = new AuthService(db, session, undefined, { logger: getLogger('auth') })

  const accountParties = new AccountPartyService(db, session)
  const products = new ProductService(db, session)
  const cashAccounts = new CashAccountService(db, session)

  handleIpc('app:get-info', () => APP_INFO)
  handleIpc('app:ping', ({ message }) => ({ message, receivedAt: new Date().toISOString() }))
  handleIpc('auth:check-setup-status', () => setup.getStatus())
  handleIpc('auth:login', (request) => auth.login(request))
  handleIpc('auth:logout', () => auth.logout())
  handleIpc('auth:get-status', () => auth.getStatus())
  handleIpc('setup:save-company-info', (request) => setup.saveCompanyInfo(request))
  handleIpc('setup:create-initial-user', (request) => setup.createInitialUser(request))
  handleIpc('setting:get', (request) => settings.get(request))
  handleIpc('setting:set', (request) => settings.set(request))
  handleIpc('account-party:list', (request) => accountParties.list(request))
  handleIpc('account-party:get-by-id', (request) => accountParties.getById(request))
  handleIpc('account-party:create', (request) => accountParties.create(request))
  handleIpc('account-party:update', (request) => accountParties.update(request))
  handleIpc('account-party:archive', (request) => accountParties.archive(request))
  handleIpc('product:list', (request) => products.list(request))
  handleIpc('product:get-by-id', (request) => products.getById(request))
  handleIpc('product:create', (request) => products.create(request))
  handleIpc('product:update', (request) => products.update(request))
  handleIpc('product:archive', (request) => products.archive(request))
  handleIpc('cash-account:list', (request) => cashAccounts.list(request))
  handleIpc('cash-account:get-by-id', (request) => cashAccounts.getById(request))
  handleIpc('cash-account:create', (request) => cashAccounts.create(request))
  handleIpc('cash-account:update', (request) => cashAccounts.update(request))
  handleIpc('cash-account:archive', (request) => cashAccounts.archive(request))
}
