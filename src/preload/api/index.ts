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
  auth: Object.freeze({
    checkSetupStatus: () => invoke('auth:check-setup-status'),
    login: (request: IpcRequest<'auth:login'>) => invoke('auth:login', request),
    logout: () => invoke('auth:logout'),
    getStatus: () => invoke('auth:get-status'),
    resetPasswordWithRecoveryCode: (
      request: IpcRequest<'auth:reset-password-with-recovery-code'>
    ) => invoke('auth:reset-password-with-recovery-code', request),
    changePassword: (request: IpcRequest<'auth:change-password'>) =>
      invoke('auth:change-password', request),
    regenerateRecoveryCode: (request: IpcRequest<'auth:regenerate-recovery-code'>) =>
      invoke('auth:regenerate-recovery-code', request)
  }),
  setup: Object.freeze({
    saveCompanyInfo: (request: IpcRequest<'setup:save-company-info'>) =>
      invoke('setup:save-company-info', request),
    createInitialUser: (request: IpcRequest<'setup:create-initial-user'>) =>
      invoke('setup:create-initial-user', request),
    googleStatus: () => invoke('setup:google-status'),
    googleConnect: () => invoke('setup:google-connect'),
    googleCancelConnect: () => invoke('setup:google-cancel-connect'),
    listDriveBackups: () => invoke('setup:list-drive-backups'),
    downloadDriveBackup: (request: IpcRequest<'setup:download-drive-backup'>) =>
      invoke('setup:download-drive-backup', request),
    pickRestoreFile: () => invoke('setup:pick-restore-file'),
    restore: (request: IpcRequest<'setup:restore'>) => invoke('setup:restore', request)
  }),
  company: Object.freeze({
    get: () => invoke('company:get'),
    update: (request: IpcRequest<'company:update'>) => invoke('company:update', request)
  }),
  setting: Object.freeze({
    get: (request: IpcRequest<'setting:get'>) => invoke('setting:get', request),
    set: (request: IpcRequest<'setting:set'>) => invoke('setting:set', request)
  }),
  accountParty: Object.freeze({
    list: (request: IpcRequest<'account-party:list'>) => invoke('account-party:list', request),
    getById: (request: IpcRequest<'account-party:get-by-id'>) =>
      invoke('account-party:get-by-id', request),
    create: (request: IpcRequest<'account-party:create'>) =>
      invoke('account-party:create', request),
    update: (request: IpcRequest<'account-party:update'>) =>
      invoke('account-party:update', request),
    archive: (request: IpcRequest<'account-party:archive'>) =>
      invoke('account-party:archive', request),
    activate: (request: IpcRequest<'account-party:activate'>) =>
      invoke('account-party:activate', request),
    getDetail: (request: IpcRequest<'account-party:get-detail'>) =>
      invoke('account-party:get-detail', request)
  }),
  product: Object.freeze({
    list: (request: IpcRequest<'product:list'>) => invoke('product:list', request),
    getById: (request: IpcRequest<'product:get-by-id'>) => invoke('product:get-by-id', request),
    findForSale: (request: IpcRequest<'product:find-for-sale'>) =>
      invoke('product:find-for-sale', request),
    create: (request: IpcRequest<'product:create'>) => invoke('product:create', request),
    update: (request: IpcRequest<'product:update'>) => invoke('product:update', request),
    archive: (request: IpcRequest<'product:archive'>) => invoke('product:archive', request)
  }),
  auditLog: Object.freeze({
    list: (request: IpcRequest<'audit-log:list'>) => invoke('audit-log:list', request)
  }),
  category: Object.freeze({
    list: (request: IpcRequest<'category:list'>) => invoke('category:list', request),
    create: (request: IpcRequest<'category:create'>) => invoke('category:create', request),
    update: (request: IpcRequest<'category:update'>) => invoke('category:update', request),
    archive: (request: IpcRequest<'category:archive'>) => invoke('category:archive', request)
  }),
  unit: Object.freeze({
    list: (request: IpcRequest<'unit:list'>) => invoke('unit:list', request),
    create: (request: IpcRequest<'unit:create'>) => invoke('unit:create', request),
    update: (request: IpcRequest<'unit:update'>) => invoke('unit:update', request),
    archive: (request: IpcRequest<'unit:archive'>) => invoke('unit:archive', request)
  }),
  warehouse: Object.freeze({
    list: (request: IpcRequest<'warehouse:list'>) => invoke('warehouse:list', request),
    create: (request: IpcRequest<'warehouse:create'>) => invoke('warehouse:create', request),
    update: (request: IpcRequest<'warehouse:update'>) => invoke('warehouse:update', request),
    archive: (request: IpcRequest<'warehouse:archive'>) => invoke('warehouse:archive', request)
  }),
  cashAccount: Object.freeze({
    list: (request: IpcRequest<'cash-account:list'>) => invoke('cash-account:list', request),
    getById: (request: IpcRequest<'cash-account:get-by-id'>) =>
      invoke('cash-account:get-by-id', request),
    create: (request: IpcRequest<'cash-account:create'>) => invoke('cash-account:create', request),
    update: (request: IpcRequest<'cash-account:update'>) => invoke('cash-account:update', request),
    archive: (request: IpcRequest<'cash-account:archive'>) =>
      invoke('cash-account:archive', request)
  }),
  invoice: Object.freeze({
    list: (request: IpcRequest<'invoice:list'>) => invoke('invoice:list', request),
    getById: (request: IpcRequest<'invoice:get-by-id'>) => invoke('invoice:get-by-id', request),
    create: (request: IpcRequest<'invoice:create'>) => invoke('invoice:create', request),
    createReturn: (request: IpcRequest<'invoice:create-return'>) =>
      invoke('invoice:create-return', request),
    createDraft: (request: IpcRequest<'invoice:create-draft'>) =>
      invoke('invoice:create-draft', request),
    updateDraft: (request: IpcRequest<'invoice:update-draft'>) =>
      invoke('invoice:update-draft', request),
    approve: (request: IpcRequest<'invoice:approve'>) => invoke('invoice:approve', request),
    cancel: (request: IpcRequest<'invoice:cancel'>) => invoke('invoice:cancel', request)
  }),
  quickSale: Object.freeze({
    complete: (request: IpcRequest<'quick-sale:complete'>) => invoke('quick-sale:complete', request)
  }),
  invoicePayment: Object.freeze({
    create: (request: IpcRequest<'invoice-payment:create'>) =>
      invoke('invoice-payment:create', request),
    listByInvoice: (request: IpcRequest<'invoice-payment:list-by-invoice'>) =>
      invoke('invoice-payment:list-by-invoice', request)
  }),
  cashMovement: Object.freeze({
    createCollection: (request: IpcRequest<'cash-movement:create-collection'>) =>
      invoke('cash-movement:create-collection', request),
    createPayment: (request: IpcRequest<'cash-movement:create-payment'>) =>
      invoke('cash-movement:create-payment', request),
    transfer: (request: IpcRequest<'cash-movement:transfer'>) =>
      invoke('cash-movement:transfer', request),
    list: (request: IpcRequest<'cash-movement:list'>) => invoke('cash-movement:list', request)
  }),
  priceList: Object.freeze({
    list: () => invoke('price-list:list'),
    get: (request: IpcRequest<'price-list:get'>) => invoke('price-list:get', request),
    save: (request: IpcRequest<'price-list:save'>) => invoke('price-list:save', request),
    partyPrices: (request: IpcRequest<'price-list:party-prices'>) =>
      invoke('price-list:party-prices', request),
    bulkUpdate: (request: IpcRequest<'price-list:bulk-update'>) =>
      invoke('price-list:bulk-update', request)
  }),
  cheque: Object.freeze({
    list: (request: IpcRequest<'cheque:list'>) => invoke('cheque:list', request),
    get: (request: IpcRequest<'cheque:get'>) => invoke('cheque:get', request),
    create: (request: IpcRequest<'cheque:create'>) => invoke('cheque:create', request),
    transition: (request: IpcRequest<'cheque:transition'>) => invoke('cheque:transition', request)
  }),
  incomeExpense: Object.freeze({
    list: (request: IpcRequest<'income-expense:list'>) => invoke('income-expense:list', request),
    create: (request: IpcRequest<'income-expense:create'>) =>
      invoke('income-expense:create', request),
    cancel: (request: IpcRequest<'income-expense:cancel'>) =>
      invoke('income-expense:cancel', request)
  }),
  accountMovement: Object.freeze({
    list: (request: IpcRequest<'account-movement:list'>) => invoke('account-movement:list', request)
  }),
  cashflow: Object.freeze({
    getProjection: () => invoke('cashflow:get-projection')
  }),
  notification: Object.freeze({
    list: (request?: IpcRequest<'notification:list'>) => invoke('notification:list', request),
    unreadCount: () => invoke('notification:unread-count'),
    markRead: (request: IpcRequest<'notification:mark-read'>) =>
      invoke('notification:mark-read', request),
    markAllRead: () => invoke('notification:mark-all-read')
  }),
  report: Object.freeze({
    getPeriod: (request: IpcRequest<'report:get-period'>) => invoke('report:get-period', request),
    getAging: (request: IpcRequest<'report:get-aging'>) => invoke('report:get-aging', request),
    getCashDay: (request: IpcRequest<'report:get-cash-day'>) =>
      invoke('report:get-cash-day', request),
    getPartySummary: (request: IpcRequest<'report:get-party-summary'>) =>
      invoke('report:get-party-summary', request),
    getProductSummary: (request: IpcRequest<'report:get-product-summary'>) =>
      invoke('report:get-product-summary', request)
  }),
  demo: Object.freeze({
    seedData: () => invoke('demo:seed-data'),
    resetAndSeed: () => invoke('demo:reset-and-seed')
  }),
  export: Object.freeze({
    list: (request: IpcRequest<'export:list'>) => invoke('export:list', request)
  }),
  importFile: Object.freeze({
    read: (request: IpcRequest<'import:read'>) => invoke('import:read', request),
    validate: (request: IpcRequest<'import:validate'>) => invoke('import:validate', request),
    commit: (request: IpcRequest<'import:commit'>) => invoke('import:commit', request),
    saveErrorReport: (request: IpcRequest<'import:error-report'>) =>
      invoke('import:error-report', request)
  }),
  importTemplate: Object.freeze({
    save: (request: IpcRequest<'import-template:save'>) => invoke('import-template:save', request)
  }),
  print: Object.freeze({
    preview: (request: IpcRequest<'print:preview'>) => invoke('print:preview', request),
    savePdf: (request: IpcRequest<'print:save-pdf'>) => invoke('print:save-pdf', request)
  }),
  license: Object.freeze({
    getStatus: () => invoke('license:get-status'),
    installText: (request: IpcRequest<'license:install-text'>) =>
      invoke('license:install-text', request),
    installFile: () => invoke('license:install-file'),
    startDemo: () => invoke('license:start-demo'),
    exitDemo: () => invoke('license:exit-demo'),
    request: (request: IpcRequest<'license:request'>) => invoke('license:request', request),
    saveBackup: () => invoke('license:save-backup')
  }),
  errorReport: Object.freeze({
    getContext: () => invoke('error-report:get-context'),
    send: (request: IpcRequest<'error-report:send'>) => invoke('error-report:send', request),
    save: (request: IpcRequest<'error-report:save'>) => invoke('error-report:save', request)
  }),
  google: Object.freeze({
    getStatus: () => invoke('google:get-status'),
    connect: () => invoke('google:connect'),
    enableMail: () => invoke('google:enable-mail'),
    cancelConnect: () => invoke('google:cancel-connect'),
    disconnect: () => invoke('google:disconnect')
  }),
  backup: Object.freeze({
    list: (request: IpcRequest<'backup:list'>) => invoke('backup:list', request),
    getStatus: () => invoke('backup:get-status'),
    getIndicator: () => invoke('backup:get-indicator'),
    createNow: () => invoke('backup:create-now'),
    pickRestoreFile: () => invoke('backup:pick-restore-file'),
    restore: (request: IpcRequest<'backup:restore'>) => invoke('backup:restore', request),
    saveToFolder: (request: IpcRequest<'backup:save-to-folder'>) =>
      invoke('backup:save-to-folder', request)
  }),
  dashboard: Object.freeze({
    getSummary: (request?: IpcRequest<'dashboard:get-summary'>) =>
      invoke('dashboard:get-summary', request),
    getRecentActivities: () => invoke('dashboard:get-recent-activities'),
    getCharts: () => invoke('dashboard:get-charts'),
    getUpcomingDues: () => invoke('dashboard:get-upcoming-dues'),
    getCriticalStock: () => invoke('dashboard:get-critical-stock')
  }),
  stockMovement: Object.freeze({
    list: (request: IpcRequest<'stock-movement:list'>) => invoke('stock-movement:list', request)
  })
})
