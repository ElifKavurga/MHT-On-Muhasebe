import type { IpcChannel, IpcRequest, IpcResponse } from '../ipc/contract'
import type { IpcResult } from './ipc'

/** İsteği olmayan kanal argümansız, isteği isteğe bağlı olan kanal tek isteğe bağlı argümanla çağrılır. */
type Call<C extends IpcChannel> = [IpcRequest<C>] extends [undefined]
  ? () => Promise<IpcResult<IpcResponse<C>>>
  : undefined extends IpcRequest<C>
    ? (request?: IpcRequest<C>) => Promise<IpcResult<IpcResponse<C>>>
    : (request: IpcRequest<C>) => Promise<IpcResult<IpcResponse<C>>>

/**
 * Arayüzün preload üzerinden eriştiği adlandırılmış API.
 * Arayüz Node, Electron veya SQLite'a doğrudan erişmez; yeni yetenekler buraya eklenir.
 */
export interface Api {
  readonly app: {
    readonly getInfo: Call<'app:get-info'>
    readonly ping: Call<'app:ping'>
  }
  readonly auth: {
    readonly checkSetupStatus: Call<'auth:check-setup-status'>
    readonly login: Call<'auth:login'>
    readonly logout: Call<'auth:logout'>
    readonly getStatus: Call<'auth:get-status'>
    readonly resetPasswordWithRecoveryCode: Call<'auth:reset-password-with-recovery-code'>
    readonly changePassword: Call<'auth:change-password'>
    readonly regenerateRecoveryCode: Call<'auth:regenerate-recovery-code'>
  }
  readonly setup: {
    readonly saveCompanyInfo: Call<'setup:save-company-info'>
    readonly createInitialUser: Call<'setup:create-initial-user'>
    readonly googleStatus: Call<'setup:google-status'>
    readonly googleConnect: Call<'setup:google-connect'>
    readonly googleCancelConnect: Call<'setup:google-cancel-connect'>
    readonly listDriveBackups: Call<'setup:list-drive-backups'>
    readonly downloadDriveBackup: Call<'setup:download-drive-backup'>
    readonly pickRestoreFile: Call<'setup:pick-restore-file'>
    readonly restore: Call<'setup:restore'>
  }
  readonly company: {
    readonly get: Call<'company:get'>
    readonly update: Call<'company:update'>
  }
  readonly setting: {
    readonly get: Call<'setting:get'>
    readonly set: Call<'setting:set'>
  }
  readonly accountParty: {
    readonly list: Call<'account-party:list'>
    readonly getById: Call<'account-party:get-by-id'>
    readonly create: Call<'account-party:create'>
    readonly update: Call<'account-party:update'>
    readonly archive: Call<'account-party:archive'>
    readonly activate: Call<'account-party:activate'>
    readonly getDetail: Call<'account-party:get-detail'>
  }
  readonly product: {
    readonly list: Call<'product:list'>
    readonly getById: Call<'product:get-by-id'>
    readonly findForSale: Call<'product:find-for-sale'>
    readonly create: Call<'product:create'>
    readonly update: Call<'product:update'>
    readonly archive: Call<'product:archive'>
  }
  readonly auditLog: {
    readonly list: Call<'audit-log:list'>
  }
  readonly category: {
    readonly list: Call<'category:list'>
    readonly create: Call<'category:create'>
    readonly update: Call<'category:update'>
    readonly archive: Call<'category:archive'>
  }
  readonly unit: {
    readonly list: Call<'unit:list'>
    readonly create: Call<'unit:create'>
    readonly update: Call<'unit:update'>
    readonly archive: Call<'unit:archive'>
  }
  readonly warehouse: {
    readonly list: Call<'warehouse:list'>
    readonly create: Call<'warehouse:create'>
    readonly update: Call<'warehouse:update'>
    readonly archive: Call<'warehouse:archive'>
  }
  readonly cashAccount: {
    readonly list: Call<'cash-account:list'>
    readonly getById: Call<'cash-account:get-by-id'>
    readonly create: Call<'cash-account:create'>
    readonly update: Call<'cash-account:update'>
    readonly archive: Call<'cash-account:archive'>
  }
  readonly invoice: {
    readonly list: Call<'invoice:list'>
    readonly getById: Call<'invoice:get-by-id'>
    readonly create: Call<'invoice:create'>
    readonly createReturn: Call<'invoice:create-return'>
    readonly createDraft: Call<'invoice:create-draft'>
    readonly updateDraft: Call<'invoice:update-draft'>
    readonly approve: Call<'invoice:approve'>
    readonly cancel: Call<'invoice:cancel'>
  }
  readonly cashflow: {
    readonly getProjection: Call<'cashflow:get-projection'>
  }
  readonly notification: {
    readonly list: Call<'notification:list'>
    readonly unreadCount: Call<'notification:unread-count'>
    readonly markRead: Call<'notification:mark-read'>
    readonly markAllRead: Call<'notification:mark-all-read'>
  }
  readonly report: {
    readonly getPeriod: Call<'report:get-period'>
    readonly getAging: Call<'report:get-aging'>
    readonly getCashDay: Call<'report:get-cash-day'>
    readonly getPartySummary: Call<'report:get-party-summary'>
    readonly getProductSummary: Call<'report:get-product-summary'>
  }
  readonly demo: {
    readonly seedData: Call<'demo:seed-data'>
    readonly resetAndSeed: Call<'demo:reset-and-seed'>
  }
  readonly export: {
    readonly list: Call<'export:list'>
  }
  readonly importFile: {
    readonly read: Call<'import:read'>
    readonly validate: Call<'import:validate'>
    readonly commit: Call<'import:commit'>
    readonly saveErrorReport: Call<'import:error-report'>
  }
  readonly importTemplate: {
    readonly save: Call<'import-template:save'>
  }
  readonly print: {
    readonly preview: Call<'print:preview'>
    readonly savePdf: Call<'print:save-pdf'>
  }
  readonly license: {
    readonly getStatus: Call<'license:get-status'>
    readonly installText: Call<'license:install-text'>
    readonly installFile: Call<'license:install-file'>
    readonly startDemo: Call<'license:start-demo'>
    readonly exitDemo: Call<'license:exit-demo'>
    readonly request: Call<'license:request'>
    readonly saveBackup: Call<'license:save-backup'>
  }
  readonly errorReport: {
    readonly getContext: Call<'error-report:get-context'>
    readonly send: Call<'error-report:send'>
    readonly save: Call<'error-report:save'>
  }
  readonly google: {
    readonly getStatus: Call<'google:get-status'>
    readonly connect: Call<'google:connect'>
    readonly enableMail: Call<'google:enable-mail'>
    readonly cancelConnect: Call<'google:cancel-connect'>
    readonly disconnect: Call<'google:disconnect'>
  }
  readonly backup: {
    readonly list: Call<'backup:list'>
    readonly getStatus: Call<'backup:get-status'>
    readonly getIndicator: Call<'backup:get-indicator'>
    readonly createNow: Call<'backup:create-now'>
    readonly pickRestoreFile: Call<'backup:pick-restore-file'>
    readonly restore: Call<'backup:restore'>
    readonly saveToFolder: Call<'backup:save-to-folder'>
  }
  readonly dashboard: {
    readonly getSummary: Call<'dashboard:get-summary'>
    readonly getRecentActivities: Call<'dashboard:get-recent-activities'>
    readonly getCharts: Call<'dashboard:get-charts'>
    readonly getUpcomingDues: Call<'dashboard:get-upcoming-dues'>
    readonly getCriticalStock: Call<'dashboard:get-critical-stock'>
  }
  readonly stockMovement: {
    readonly list: Call<'stock-movement:list'>
  }
  readonly accountMovement: {
    readonly list: Call<'account-movement:list'>
  }
  readonly quickSale: {
    readonly complete: Call<'quick-sale:complete'>
  }
  readonly invoicePayment: {
    readonly create: Call<'invoice-payment:create'>
    readonly listByInvoice: Call<'invoice-payment:list-by-invoice'>
  }
  readonly priceList: {
    readonly list: Call<'price-list:list'>
    readonly get: Call<'price-list:get'>
    readonly save: Call<'price-list:save'>
    readonly partyPrices: Call<'price-list:party-prices'>
    readonly bulkUpdate: Call<'price-list:bulk-update'>
  }
  readonly cheque: {
    readonly list: Call<'cheque:list'>
    readonly get: Call<'cheque:get'>
    readonly create: Call<'cheque:create'>
    readonly transition: Call<'cheque:transition'>
  }
  readonly incomeExpense: {
    readonly list: Call<'income-expense:list'>
    readonly create: Call<'income-expense:create'>
    readonly cancel: Call<'income-expense:cancel'>
  }
  readonly cashMovement: {
    readonly createCollection: Call<'cash-movement:create-collection'>
    readonly createPayment: Call<'cash-movement:create-payment'>
    readonly transfer: Call<'cash-movement:transfer'>
    readonly list: Call<'cash-movement:list'>
  }
}
