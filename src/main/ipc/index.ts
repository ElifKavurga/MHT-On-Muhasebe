import type Database from 'better-sqlite3'
import { app, ipcMain } from 'electron'
import { arch, release, type } from 'node:os'
import { APP_INFO } from '@shared/constants/app'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { IpcChannel } from '@shared/ipc/contract'
import { SessionStore } from '../auth/session-store'
import { getAppSource, isTrustedSender } from '../security/electron-hardening'
import { getLogDir, getLogger } from '../logging'
import { getMachineId } from '../license/machine-id'
import { ErrorReportService } from '../services/error-report-service'
import { loadMigrations } from '../db/migrations-loader'
import { AccountPartyService } from '../services/account-party-service'
import { AuditLogService } from '../services/audit-log-service'
import { AuthService } from '../services/auth-service'
import { CompanyService } from '../services/company-service'
import { CashAccountService } from '../services/cash-account-service'
import { CategoryService } from '../services/category-service'
import { UnitService } from '../services/unit-service'
import { WarehouseService } from '../services/warehouse-service'
import { NOTIFICATION_RULES } from '../notifications/rules'
import { AgingService } from '../services/aging-service'
import { CashflowService } from '../services/cashflow-service'
import { CashDayService } from '../services/cash-day-service'
import { NotificationService } from '../services/notification-service'
import { ReportService } from '../services/report-service'
import { DemoService } from '../services/demo-service'
import { DashboardService } from '../services/dashboard-service'
import { InvoicePaymentService } from '../services/invoice-payment-service'
import { QuickSaleService } from '../services/quick-sale-service'
import { InvoiceService } from '../services/invoice-service'
import { ProductService } from '../services/product-service'
import { AccountMovementService } from '../services/account-movement-service'
import { CashMovementService } from '../services/cash-movement-service'
import { ChequeService } from '../services/cheque-service'
import { PriceListService } from '../services/price-list-service'
import { IncomeExpenseService } from '../services/income-expense-service'
import { StockMovementService } from '../services/stock-movement-service'
import { SettingService } from '../services/setting-service'
import { SetupService } from '../services/setup-service'
import { ManualBackupService } from '../services/manual-backup-service'
import { BackupQueryService } from '../services/backup-query-service'
import { GoogleAuthService } from '../services/google-auth-service'
import { DriveClient } from '../google/drive-client'
import { DriveFolderService } from '../services/drive-folder-service'
import { DriveUploadService } from '../services/drive-upload-service'
import { DriveRetentionService } from '../services/drive-retention-service'
import { SetupRestoreService } from '../services/setup-restore-service'
import { type ChooseSavePath, ExportService } from '../export/export-service'
import { createListExporters } from '../export/list-exporters'
import { type ChooseImportFile, ImportReadService } from '../import/import-read-service'
import { ImportValidateService } from '../import/import-validate-service'
import { ImportCommitService } from '../import/import-commit-service'
import { ImportTemplateService } from '../import/import-template-service'
import { type ChoosePdfPath, type PrintRenderer, PrintService } from '../print/print-service'
import type { GoogleConfig } from '../google/google-config'
import type { GoogleTokenStore } from '../google/token-store'
import { type ChooseFile, type DatabaseHandle, RestoreService } from '../services/restore-service'
import { type ChooseFolder, FolderBackupService } from '../services/folder-backup-service'
import type { BackupService } from '../services/backup-service'
import type { BackupScheduler } from '../backup/backup-scheduler'
import { BackupKind } from '@shared/constants/backup'
import { UserRepository } from '../repositories/user-repository'
import { createIpcHandler, type IpcHandlerFn } from './handler'

/**
 * Kanalı `ipcMain.handle` ile kaydeder. Yalnızca uygulama sayfasından gelen çağrı kabul edilir ve her
 * çağrı Zod ile doğrulanır.
 */
export function handleIpc<C extends IpcChannel>(channel: C, handler: IpcHandlerFn<C>): void {
  const log = getLogger('ipc')
  const run = createIpcHandler(channel, handler, log)
  ipcMain.handle(channel, (event, payload: unknown) => {
    if (!isTrustedSender(event.senderFrame, getAppSource())) {
      log.warn(`Tanınmayan kaynaktan istek reddedildi: ${channel}`, {
        code: AppErrorCode.UNAUTHORIZED
      })
      return { ok: false, code: AppErrorCode.UNAUTHORIZED, message: 'İstek reddedildi.' }
    }
    return run(payload)
  })
}

export interface IpcDependencies {
  /** Açılışta kurulamadıysa null; yedek kanalları anlaşılır hata döner. */
  backupScheduler: BackupScheduler | null
  backupService: BackupService | null
  /** Main süreçte klasör seçme penceresi; testte sahtesi verilir. */
  chooseBackupFolder: ChooseFolder
  /** Main süreçte geri yüklenecek .db.gz dosyasını seçtiren pencere. */
  chooseRestoreFile: ChooseFile
  /** Geri yüklemede bağlantıyı kapatma ve yeniden başlatma. */
  database: DatabaseHandle | null
  google: GoogleConfig
  /** Adresi sistem tarayıcısında açar. */
  openExternal: (url: string) => Promise<void>
  /** Dışa aktarma dosyasının kaydedileceği yeri kullanıcıya seçtirir (kayıt penceresi). */
  chooseExportPath: ChooseSavePath
  chooseImportFile: ChooseImportFile
  /** PDF'in kaydedileceği dosyayı kullanıcıya seçtirir (kayıt penceresi). */
  choosePdfPath: ChoosePdfPath
  /** Hata raporu metin dosyasının kaydedileceği yeri seçtirir; vazgeçilirse null. */
  chooseReportPath: (defaultName: string) => Promise<string | null>
  /** Belge HTML'ini Electron'da PDF'e çeviren ve önizleme penceresini açan katman. */
  printRenderer: PrintRenderer
  /** Kurulumda Drive'dan indirilen yedeklerin geçici klasörü (açılışta temizlenir). */
  downloadDir: string
  /** İşletim sistemine göre ağ bağlantısı var mı (Electron `net.isOnline`); Drive kuyruğu için. */
  isOnline?: () => boolean
  /** Google yenileme belirtecinin şifreli deposu. */
  googleTokens: GoogleTokenStore
  /** Demo modunda: parolasız, ana süreçte kendiliğinden açılan oturum (S9-A1.4). */
  autoSession?: { userId: number; username: string }
}

/** IPC -> servis -> repository zincirini kurar; servisler bağlantıyı parametre olarak alır. */
export function registerIpcHandlers(db: Database.Database, deps: IpcDependencies): void {
  const setup = new SetupService(db)
  const session = new SessionStore()
  if (deps.autoSession) session.start(deps.autoSession.userId, deps.autoSession.username)
  const settings = new SettingService(db, session)
  const auth = new AuthService(db, session, undefined, { logger: getLogger('auth') })

  const accountParties = new AccountPartyService(db, session)
  const auditLogs = new AuditLogService(db, session)
  const products = new ProductService(db, session)
  const cashAccounts = new CashAccountService(db, session)
  const categories = new CategoryService(db, session)
  const units = new UnitService(db, session)
  const warehouses = new WarehouseService(db, session)
  const company = new CompanyService(db, session)
  const invoices = new InvoiceService(db, session)
  const stockMovements = new StockMovementService(db, session)
  const accountMovements = new AccountMovementService(db, session)
  const cashMovements = new CashMovementService(db, session)
  const incomeExpenses = new IncomeExpenseService(db, session)
  const cheques = new ChequeService(db, session)
  const priceLists = new PriceListService(db, session)
  const dashboard = new DashboardService(db, session)
  const demo = new DemoService(db, session)
  const invoicePayments = new InvoicePaymentService(db, session)
  const quickSale = new QuickSaleService(db, session, invoices, invoicePayments)
  const reports = new ReportService(db, session)
  const aging = new AgingService(db, session)
  const cashflow = new CashflowService(db, session)
  const cashDay = new CashDayService(db, session)
  const manualBackup = new ManualBackupService(
    db,
    session,
    deps.backupScheduler,
    getLogger('backup')
  )
  // Drive kuyruğu Google bağlantısı kurulunca uyandırılır; servis aşağıda oluşturulur.
  let driveUploads: DriveUploadService | null = null
  const googleAuth = new GoogleAuthService(db, session, deps.google, {
    openExternal: deps.openExternal,
    store: deps.googleTokens,
    log: getLogger('google'),
    onConnected: () => driveUploads?.onConnected()
  })
  const errorReports = new ErrorReportService(session, {
    appVersion: app.getVersion(),
    os: `${type()} ${release()} (${arch()})`,
    logDir: getLogDir(),
    getInstallationId: getMachineId,
    chooseSavePath: deps.chooseReportPath,
    mail: googleAuth,
    isOnline: deps.isOnline,
    log: getLogger('error-report')
  })
  const driveLog = getLogger('drive')
  const users = new UserRepository(db)
  const scheduler = deps.backupScheduler
  // Drive kayıtları (klasör kimliği, kuyruk) veri değişikliği sayılmaz.
  const bookkeeping = <T>(fn: () => T): T => (scheduler ? scheduler.excludeFromChanges(fn) : fn())
  const drive = deps.google.enabled
    ? (() => {
        const client = new DriveClient(googleAuth)
        return { client, folders: new DriveFolderService(db, client, driveLog, bookkeeping) }
      })()
    : null
  if (drive && scheduler && deps.backupService) {
    const { client, folders } = drive
    const backupService = deps.backupService
    const uploads = new DriveUploadService(db, {
      client,
      folders,
      retention: new DriveRetentionService(db, {
        client,
        folders,
        policy: () => backupService.retentionPolicy(),
        bookkeeping,
        log: driveLog
      }),
      backupDir: deps.backupService.backupDir,
      appVersion: deps.backupService.appVersion,
      isConnected: () => googleAuth.getState() === 'connected',
      isOnline: deps.isOnline,
      shouldUpload: (record) => record.kind !== BackupKind.PRE_RESTORE || users.hasUser(),
      whenReady: () => googleAuth.whenReady(),
      bookkeeping,
      log: driveLog
    })
    scheduler.addCreatedListener((record) => {
      uploads.enqueue(record)
    })
    driveUploads = uploads
    void uploads.start()
  }
  const backupQueries = new BackupQueryService(db, session, deps.backupScheduler !== null, {
    hasUnsavedChanges: scheduler ? () => scheduler.hasUnsavedChanges() : undefined,
    googleState: async () => {
      await googleAuth.whenReady()
      return googleAuth.getState()
    }
  })
  const restore = new RestoreService(db, session, deps.backupService, deps.chooseRestoreFile, {
    appSchemaVersion: Math.max(0, ...loadMigrations().map((m) => m.version)),
    scheduler: deps.backupScheduler,
    database: deps.database,
    log: getLogger('backup')
  })
  const notifications = new NotificationService(db, session, {
    rules: NOTIFICATION_RULES,
    bookkeeping,
    log: getLogger('notification')
  })
  const exports = new ExportService(db, session, {
    exporters: createListExporters({
      accountParties,
      products,
      reports,
      aging,
      cashflow,
      cashDay,
      auditLog: auditLogs
    }),
    chooseSavePath: deps.chooseExportPath,
    log: getLogger('export')
  })
  const importReader = new ImportReadService(session, {
    chooseFile: deps.chooseImportFile,
    log: getLogger('import')
  })
  const importValidator = new ImportValidateService(db, session, importReader, {
    chooseSavePath: deps.chooseExportPath,
    log: getLogger('import')
  })
  const importCommitter = new ImportCommitService(db, session, importReader, importValidator, {
    products,
    accountParties
  })
  const importTemplates = new ImportTemplateService(session, {
    chooseSavePath: deps.chooseExportPath,
    log: getLogger('import-template')
  })
  const printing = new PrintService(db, session, {
    renderer: deps.printRenderer,
    company: { get: () => company.get() },
    invoices: { getById: (request) => invoices.getById(request) },
    accountParties: { getById: (request) => accountParties.getById(request) },
    accountMovements,
    reports,
    aging,
    cashDay,
    choosePdfPath: deps.choosePdfPath,
    log: getLogger('print')
  })
  const setupRestore = new SetupRestoreService(db, {
    restore: deps.backupService ? restore : null,
    google: googleAuth,
    drive,
    downloadDir: deps.downloadDir,
    log: getLogger('backup')
  })
  const folderBackup = new FolderBackupService(
    db,
    session,
    deps.backupScheduler && deps.backupService
      ? {
          backups: deps.backupService,
          scheduler: deps.backupScheduler,
          manual: manualBackup,
          chooseFolder: deps.chooseBackupFolder
        }
      : null,
    getLogger('backup')
  )

  handleIpc('app:get-info', () => APP_INFO)
  handleIpc('app:ping', ({ message }) => ({ message, receivedAt: new Date().toISOString() }))
  handleIpc('auth:check-setup-status', () => setup.getStatus())
  handleIpc('auth:login', (request) => auth.login(request))
  handleIpc('auth:logout', () => auth.logout())
  handleIpc('auth:get-status', () => auth.getStatus())
  handleIpc('auth:reset-password-with-recovery-code', (request) =>
    auth.resetPasswordWithRecoveryCode(request)
  )
  handleIpc('auth:change-password', (request) => auth.changePassword(request))
  handleIpc('auth:regenerate-recovery-code', (request) => auth.regenerateRecoveryCode(request))
  handleIpc('setup:save-company-info', (request) => setup.saveCompanyInfo(request))
  handleIpc('setup:create-initial-user', (request) => setup.createInitialUser(request))
  handleIpc('setup:google-status', () => setupRestore.googleStatus())
  handleIpc('setup:google-connect', () => setupRestore.googleConnect())
  handleIpc('setup:google-cancel-connect', () => setupRestore.googleCancelConnect())
  handleIpc('setup:list-drive-backups', () => setupRestore.listDriveBackups())
  handleIpc('setup:download-drive-backup', (request) => setupRestore.downloadDriveBackup(request))
  handleIpc('setup:pick-restore-file', () => setupRestore.pickRestoreFile())
  handleIpc('setup:restore', (request) => setupRestore.restore(request))
  handleIpc('company:get', () => company.get())
  handleIpc('company:update', (request) => company.update(request))
  handleIpc('setting:get', (request) => settings.get(request))
  handleIpc('setting:set', (request) => settings.set(request))
  handleIpc('audit-log:list', (request) => auditLogs.list(request))
  handleIpc('account-party:list', (request) => accountParties.list(request))
  handleIpc('account-party:get-by-id', (request) => accountParties.getById(request))
  handleIpc('account-party:create', (request) => accountParties.create(request))
  handleIpc('account-party:update', (request) => accountParties.update(request))
  handleIpc('account-party:archive', (request) => accountParties.archive(request))
  handleIpc('account-party:activate', (request) => accountParties.activate(request))
  handleIpc('product:list', (request) => products.list(request))
  handleIpc('product:get-by-id', (request) => products.getById(request))
  handleIpc('product:find-for-sale', (request) => products.findForSale(request))
  handleIpc('product:create', (request) => products.create(request))
  handleIpc('product:update', (request) => products.update(request))
  handleIpc('product:archive', (request) => products.archive(request))
  handleIpc('category:list', (request) => categories.list(request))
  handleIpc('category:create', (request) => categories.create(request))
  handleIpc('category:update', (request) => {
    const { id, ...input } = request
    return categories.update(id, input)
  })
  handleIpc('category:archive', (request) => categories.archive(request.id))
  handleIpc('unit:list', (request) => units.list(request))
  handleIpc('unit:create', (request) => units.create(request))
  handleIpc('unit:update', (request) => {
    const { id, ...input } = request
    return units.update(id, input)
  })
  handleIpc('unit:archive', (request) => units.archive(request.id))
  handleIpc('warehouse:list', (request) => warehouses.list(request))
  handleIpc('warehouse:create', (request) => warehouses.create(request))
  handleIpc('warehouse:update', (request) => {
    const { id, ...input } = request
    return warehouses.update(id, input)
  })
  handleIpc('warehouse:archive', (request) => warehouses.archive(request.id))
  handleIpc('cash-account:list', (request) => cashAccounts.list(request))
  handleIpc('cash-account:get-by-id', (request) => cashAccounts.getById(request))
  handleIpc('cash-account:create', (request) => cashAccounts.create(request))
  handleIpc('cash-account:update', (request) => cashAccounts.update(request))
  handleIpc('cash-account:archive', (request) => cashAccounts.archive(request))
  handleIpc('invoice:list', (request) => invoices.list(request))
  handleIpc('invoice:get-by-id', (request) => invoices.getById(request))
  handleIpc('invoice:create', (request) => invoices.create(request))
  handleIpc('invoice:create-return', (request) => invoices.createReturn(request))
  handleIpc('invoice:create-draft', (request) => invoices.createDraft(request))
  handleIpc('invoice:update-draft', (request) => invoices.updateDraft(request))
  handleIpc('invoice:approve', (request) => invoices.approve(request))
  handleIpc('invoice:cancel', (request) => invoices.cancel(request))
  handleIpc('stock-movement:list', (request) => stockMovements.list(request))
  handleIpc('account-movement:list', (request) => accountMovements.list(request))
  handleIpc('account-party:get-detail', (request) =>
    accountMovements.getAccountPartyDetailWithSummary(request)
  )
  handleIpc('cash-movement:create-collection', (request) => cashMovements.createCollection(request))
  handleIpc('cash-movement:create-payment', (request) => cashMovements.createPayment(request))
  handleIpc('quick-sale:complete', (request) => quickSale.complete(request))
  handleIpc('invoice-payment:create', (request) => invoicePayments.payInvoice(request))
  handleIpc('invoice-payment:list-by-invoice', (request) => invoicePayments.listByInvoice(request))
  handleIpc('cash-movement:transfer', (request) => cashMovements.transferBetweenAccounts(request))
  handleIpc('cash-movement:list', (request) => cashMovements.list(request))
  handleIpc('price-list:list', () => priceLists.list())
  handleIpc('price-list:get', (request) => priceLists.get(request))
  handleIpc('price-list:save', (request) => priceLists.save(request))
  handleIpc('price-list:party-prices', (request) => priceLists.partyPrices(request))
  handleIpc('price-list:bulk-update', (request) => priceLists.bulkUpdate(request))
  handleIpc('cheque:list', (request) => cheques.list(request))
  handleIpc('cheque:get', (request) => cheques.get(request))
  handleIpc('cheque:create', (request) => cheques.create(request))
  handleIpc('cheque:transition', (request) => cheques.transition(request))
  handleIpc('income-expense:list', (request) => incomeExpenses.list(request))
  handleIpc('income-expense:create', (request) => incomeExpenses.create(request))
  handleIpc('income-expense:cancel', (request) => incomeExpenses.cancel(request))
  handleIpc('report:get-period', (request) => reports.getPeriodReport(request))
  handleIpc('report:get-aging', (request) => aging.getAging(request))
  handleIpc('report:get-cash-day', (request) => cashDay.getDayEnd(request))
  handleIpc('report:get-party-summary', (request) => reports.getPartySummary(request))
  handleIpc('report:get-product-summary', (request) => reports.getProductSummary(request))
  handleIpc('cashflow:get-projection', () => cashflow.getProjection())
  handleIpc('notification:list', (request) => notifications.list(request))
  handleIpc('notification:unread-count', () => notifications.unreadCount())
  handleIpc('notification:mark-read', (request) => notifications.markRead(request))
  handleIpc('notification:mark-all-read', () => notifications.markAllRead())
  handleIpc('demo:seed-data', () => demo.seedData())
  handleIpc('demo:reset-and-seed', () => demo.resetAndSeed())
  handleIpc('dashboard:get-summary', (request) => dashboard.getSummaryStats(request))
  handleIpc('dashboard:get-recent-activities', () => dashboard.getRecentActivities())
  handleIpc('dashboard:get-charts', () => dashboard.getCharts())
  handleIpc('dashboard:get-upcoming-dues', () => dashboard.getUpcomingDues())
  handleIpc('dashboard:get-critical-stock', () => dashboard.getCriticalStock())
  handleIpc('error-report:get-context', () => errorReports.getContext())
  handleIpc('error-report:send', (request) => errorReports.send(request))
  handleIpc('error-report:save', (request) => errorReports.save(request))
  handleIpc('google:get-status', () => googleAuth.getStatus())
  handleIpc('google:connect', () => googleAuth.connect())
  handleIpc('google:enable-mail', () => googleAuth.enableMail())
  handleIpc('google:cancel-connect', () => googleAuth.cancel())
  handleIpc('google:disconnect', () => googleAuth.disconnect())
  handleIpc('backup:list', (request) => backupQueries.list(request))
  handleIpc('backup:get-status', () => backupQueries.getStatus())
  handleIpc('backup:get-indicator', () => backupQueries.getIndicator())
  handleIpc('export:list', (request) => exports.exportList(request))
  handleIpc('import:read', (request) => importReader.read(request))
  handleIpc('import:validate', (request) => importValidator.validate(request))
  handleIpc('import:commit', (request) => importCommitter.commit(request))
  handleIpc('import:error-report', (request) => importValidator.saveErrorReport(request))
  handleIpc('import-template:save', (request) => importTemplates.save(request))
  handleIpc('print:preview', (request) => printing.preview(request))
  handleIpc('print:save-pdf', (request) => printing.savePdf(request))
  handleIpc('backup:create-now', () => manualBackup.createNow())
  handleIpc('backup:pick-restore-file', () => restore.pickFile())
  handleIpc('backup:restore', (request) => restore.restore(request))
  handleIpc('backup:save-to-folder', (request) => folderBackup.saveToFolder(request))
}
