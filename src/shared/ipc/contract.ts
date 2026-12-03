import { z } from 'zod'
import {
  errorReportContextSchema,
  errorReportSaveRequestSchema,
  errorReportSaveResponseSchema,
  errorReportSendRequestSchema,
  errorReportSendResponseSchema
} from '../schemas/error-report'
import {
  categoryInputSchema,
  categoryUpdateRequestSchema,
  categoryRecordSchema,
  categoryListRequestSchema,
  categoryListResponseSchema,
  categoryIdRequestSchema,
  unitInputSchema,
  unitUpdateRequestSchema,
  unitRecordSchema,
  unitListRequestSchema,
  unitListResponseSchema,
  unitIdRequestSchema,
  warehouseInputSchema,
  warehouseUpdateRequestSchema,
  warehouseRecordSchema,
  warehouseListRequestSchema,
  warehouseListResponseSchema,
  warehouseIdRequestSchema
} from '../schemas/catalog'
import {
  changePasswordRequestSchema,
  initialUserResultSchema,
  initialUserSchema,
  recoveryCodeResultSchema,
  regenerateRecoveryCodeRequestSchema,
  resetPasswordWithRecoveryCodeSchema
} from '../schemas/account'
import { auditLogListRequestSchema, auditLogListResponseSchema } from '../schemas/audit-log'
import {
  licenseInstallResponseSchema,
  licenseInstallTextRequestSchema,
  licenseRequestResponseSchema,
  licenseRequestSchema,
  licenseRestartResponseSchema,
  licenseSaveBackupResponseSchema,
  licenseStatusSchema
} from '../schemas/license'
import {
  googleCancelConnectResponseSchema,
  googleConnectResponseSchema,
  googleDisconnectResponseSchema,
  googleEnableMailResponseSchema,
  googleStatusResponseSchema
} from '../schemas/google'
import {
  backupIndicatorSchema,
  backupListRequestSchema,
  backupListResponseSchema,
  backupLogRecordSchema,
  backupPickRestoreFileResponseSchema,
  backupRestoreRequestSchema,
  backupRestoreResponseSchema,
  backupStatusSchema,
  backupSaveToFolderRequestSchema,
  backupSaveToFolderResponseSchema,
  restorePickedFileSchema,
  setupDownloadDriveBackupRequestSchema,
  setupDriveBackupListResponseSchema,
  setupRestoreRequestSchema
} from '../schemas/backup'
import { exportListRequestSchema, exportListResponseSchema } from '../schemas/export'
import { importReadRequestSchema, importReadResponseSchema } from '../schemas/import-read'
import {
  importCommitRequestSchema,
  importCommitResponseSchema,
  importErrorReportRequestSchema,
  importErrorReportResponseSchema,
  importValidateRequestSchema,
  importValidateResponseSchema
} from '../schemas/import-validate'
import {
  importTemplateSaveRequestSchema,
  importTemplateSaveResponseSchema
} from '../schemas/import-template'
import {
  printDocumentRequestSchema,
  printPreviewResponseSchema,
  printSavePdfResponseSchema
} from '../schemas/print'
import {
  accountPartyIdRequestSchema,
  accountPartyInputSchema,
  accountPartyListRequestSchema,
  accountPartyListResponseSchema,
  accountPartyRecordSchema,
  accountPartyUpdateRequestSchema
} from '../schemas/account-party'
import {
  productIdRequestSchema,
  productLookupRequestSchema,
  productInputSchema,
  productListRequestSchema,
  productListResponseSchema,
  productRecordSchema,
  productUpdateRequestSchema
} from '../schemas/product'
import {
  cashAccountIdRequestSchema,
  cashAccountCreateSchema,
  cashAccountListRequestSchema,
  cashAccountListResponseSchema,
  cashAccountRecordSchema,
  cashAccountUpdateRequestSchema
} from '../schemas/cash-account'
import {
  invoiceDetailSchema,
  invoiceIdRequestSchema,
  invoiceInputSchema,
  invoiceReturnInputSchema,
  invoiceListRequestSchema,
  invoiceListResponseSchema,
  invoiceDraftUpdateSchema
} from '../schemas/invoice'
import {
  stockMovementListRequestSchema,
  stockMovementListResponseSchema
} from '../schemas/stock-movement'
import { quickSaleInputSchema, quickSaleResultSchema } from '../schemas/quick-sale'
import {
  invoicePaymentInputSchema,
  invoicePaymentListRequestSchema,
  invoicePaymentListResponseSchema,
  invoicePaymentResultSchema
} from '../schemas/invoice-payment'
import {
  accountPartyDetailRequestSchema,
  accountPartyDetailSchema,
  accountMovementListRequestSchema,
  accountMovementListResponseSchema
} from '../schemas/account-movement'
import {
  cashMovementInputSchema,
  cashTransferInputSchema,
  cashTransferResultSchema,
  cashMovementListRequestSchema,
  cashMovementListResponseSchema,
  cashMovementRecordSchema
} from '../schemas/cash-movement'
import { agingReportSchema, agingRequestSchema } from '../schemas/aging'
import { cashDayReportSchema, cashDayRequestSchema } from '../schemas/cash-day'
import { cashProjectionSchema } from '../schemas/cashflow'
import {
  chequeGetRequestSchema,
  chequeInputSchema,
  chequeListRequestSchema,
  chequeListResponseSchema,
  chequeRecordSchema,
  chequeTransitionInputSchema
} from '../schemas/cheque'
import {
  bulkPriceRequestSchema,
  bulkPriceResponseSchema,
  partyPricesRequestSchema,
  partyPricesResponseSchema,
  priceListDetailSchema,
  priceListGetRequestSchema,
  priceListInputSchema,
  priceListListResponseSchema
} from '../schemas/price-list'
import {
  incomeExpenseCancelRequestSchema,
  incomeExpenseInputSchema,
  incomeExpenseListRequestSchema,
  incomeExpenseListResponseSchema,
  incomeExpenseRecordSchema
} from '../schemas/income-expense'
import { partySummaryReportSchema, partySummaryRequestSchema } from '../schemas/party-summary'
import { productSummaryReportSchema, productSummaryRequestSchema } from '../schemas/product-summary'
import {
  notificationIdRequestSchema,
  notificationListRequestSchema,
  notificationListResponseSchema,
  notificationMarkResponseSchema,
  notificationUnreadResponseSchema
} from '../schemas/notification'
import { periodReportRequestSchema, periodReportSchema } from '../schemas/report'
import {
  criticalStockSchema,
  dashboardChartsSchema,
  dashboardSummaryRequestSchema,
  dashboardSummarySchema,
  recentActivitiesSchema,
  upcomingDuesSchema
} from '../schemas/dashboard'
import { authStatusSchema, loginRequestSchema, sessionInfoSchema } from '../schemas/auth'
import { companyInfoSchema } from '../schemas/company'

z.config(z.locales.tr())

export const appInfoSchema = z.object({
  name: z.string(),
  motto: z.string()
})

export const pingRequestSchema = z.strictObject({
  message: z.string().min(1).max(100)
})

export const pingResponseSchema = z.object({
  message: z.string(),
  receivedAt: z.string()
})

export const settingKeySchema = z
  .string()
  .max(64)
  .regex(
    /^[a-z][a-z0-9_.]*$/,
    'Anahtar küçük harfle başlamalı; harf, rakam, nokta ve alt çizgi içerebilir'
  )

export const settingGetRequestSchema = z.strictObject({ key: settingKeySchema })

export const settingSetRequestSchema = z.strictObject({
  key: settingKeySchema,
  value: z.string().max(1000)
})

export const settingGetResponseSchema = z.object({
  key: z.string(),
  value: z.string().nullable()
})

export const setupStatusSchema = z.object({
  isSetupComplete: z.boolean()
})

/** IPC kanalları: her kanalın istek ve yanıt şeması burada tanımlanır. */
export const ipcContract = {
  'app:get-info': { request: z.undefined(), response: appInfoSchema },
  'app:ping': { request: pingRequestSchema, response: pingResponseSchema },
  'auth:login': { request: loginRequestSchema, response: sessionInfoSchema },
  'auth:logout': { request: z.undefined(), response: z.null() },
  'auth:get-status': { request: z.undefined(), response: authStatusSchema },
  'auth:reset-password-with-recovery-code': {
    request: resetPasswordWithRecoveryCodeSchema,
    response: z.null()
  },
  'auth:change-password': { request: changePasswordRequestSchema, response: z.null() },
  'auth:regenerate-recovery-code': {
    request: regenerateRecoveryCodeRequestSchema,
    response: recoveryCodeResultSchema
  },
  'auth:check-setup-status': { request: z.undefined(), response: setupStatusSchema },
  'setup:save-company-info': { request: companyInfoSchema, response: companyInfoSchema },
  'company:get': { request: z.undefined(), response: companyInfoSchema },
  'company:update': { request: companyInfoSchema, response: companyInfoSchema },
  'setup:create-initial-user': { request: initialUserSchema, response: initialUserResultSchema },
  // Kurulum sihirbazında "Yedekten geri dön" (S5-A6.1): oturum yoktur; yalnızca henüz kullanıcı
  // yokken çalışır, kullanıcı varsa reddedilir.
  'setup:google-status': { request: z.undefined(), response: googleStatusResponseSchema },
  'setup:google-connect': { request: z.undefined(), response: googleConnectResponseSchema },
  'setup:google-cancel-connect': {
    request: z.undefined(),
    response: googleCancelConnectResponseSchema
  },
  'setup:list-drive-backups': {
    request: z.undefined(),
    response: setupDriveBackupListResponseSchema
  },
  'setup:download-drive-backup': {
    request: setupDownloadDriveBackupRequestSchema,
    response: restorePickedFileSchema
  },
  'setup:pick-restore-file': {
    request: z.undefined(),
    response: backupPickRestoreFileResponseSchema
  },
  'setup:restore': { request: setupRestoreRequestSchema, response: backupRestoreResponseSchema },
  'setting:get': { request: settingGetRequestSchema, response: settingGetResponseSchema },
  'setting:set': {
    request: settingSetRequestSchema,
    response: settingGetResponseSchema.extend({ value: z.string() })
  },
  'audit-log:list': { request: auditLogListRequestSchema, response: auditLogListResponseSchema },
  'account-party:list': {
    request: accountPartyListRequestSchema,
    response: accountPartyListResponseSchema
  },
  'account-party:get-by-id': {
    request: accountPartyIdRequestSchema,
    response: accountPartyRecordSchema
  },
  'account-party:create': { request: accountPartyInputSchema, response: accountPartyRecordSchema },
  'account-party:update': {
    request: accountPartyUpdateRequestSchema,
    response: accountPartyRecordSchema
  },
  'account-party:archive': {
    request: accountPartyIdRequestSchema,
    response: accountPartyRecordSchema
  },
  'account-party:activate': {
    request: accountPartyIdRequestSchema,
    response: accountPartyRecordSchema
  },
  'product:list': { request: productListRequestSchema, response: productListResponseSchema },
  /** Listeyi (ekrandaki süzgeçle tüm sayfalar) .xlsx/.csv olarak kaydeder; yer main'de seçilir. */
  'export:list': { request: exportListRequestSchema, response: exportListResponseSchema },
  'import:read': { request: importReadRequestSchema, response: importReadResponseSchema },
  'import:validate': {
    request: importValidateRequestSchema,
    response: importValidateResponseSchema
  },
  'import:commit': { request: importCommitRequestSchema, response: importCommitResponseSchema },
  'import:error-report': {
    request: importErrorReportRequestSchema,
    response: importErrorReportResponseSchema
  },
  'import-template:save': {
    request: importTemplateSaveRequestSchema,
    response: importTemplateSaveResponseSchema
  },
  /** Belgeyi (HTML main'de üretilir) yazdır önizleme penceresinde açar. */
  'print:preview': { request: printDocumentRequestSchema, response: printPreviewResponseSchema },
  /** Belgeyi A4 PDF olarak üretir; yer main'deki kayıt penceresinde seçilir. */
  'print:save-pdf': { request: printDocumentRequestSchema, response: printSavePdfResponseSchema },
  'product:get-by-id': { request: productIdRequestSchema, response: productRecordSchema },
  'product:find-for-sale': {
    request: productLookupRequestSchema,
    response: productRecordSchema.nullable()
  },
  'product:create': { request: productInputSchema, response: productRecordSchema },
  'product:update': { request: productUpdateRequestSchema, response: productRecordSchema },
  'product:archive': { request: productIdRequestSchema, response: productRecordSchema },
  'cash-account:list': {
    request: cashAccountListRequestSchema,
    response: cashAccountListResponseSchema
  },
  'cash-account:get-by-id': {
    request: cashAccountIdRequestSchema,
    response: cashAccountRecordSchema
  },
  'cash-account:create': { request: cashAccountCreateSchema, response: cashAccountRecordSchema },
  'cash-account:update': {
    request: cashAccountUpdateRequestSchema,
    response: cashAccountRecordSchema
  },
  'cash-account:archive': {
    request: cashAccountIdRequestSchema,
    response: cashAccountRecordSchema
  },
  'category:list': { request: categoryListRequestSchema, response: categoryListResponseSchema },
  'category:create': { request: categoryInputSchema, response: categoryRecordSchema },
  'category:update': { request: categoryUpdateRequestSchema, response: categoryRecordSchema },
  'category:archive': { request: categoryIdRequestSchema, response: categoryRecordSchema },
  'unit:list': { request: unitListRequestSchema, response: unitListResponseSchema },
  'unit:create': { request: unitInputSchema, response: unitRecordSchema },
  'unit:update': { request: unitUpdateRequestSchema, response: unitRecordSchema },
  'unit:archive': { request: unitIdRequestSchema, response: unitRecordSchema },
  'warehouse:list': { request: warehouseListRequestSchema, response: warehouseListResponseSchema },
  'warehouse:create': { request: warehouseInputSchema, response: warehouseRecordSchema },
  'warehouse:update': { request: warehouseUpdateRequestSchema, response: warehouseRecordSchema },
  'warehouse:archive': { request: warehouseIdRequestSchema, response: warehouseRecordSchema },
  'invoice:list': { request: invoiceListRequestSchema, response: invoiceListResponseSchema },
  'invoice:get-by-id': { request: invoiceIdRequestSchema, response: invoiceDetailSchema },
  'invoice:create': { request: invoiceInputSchema, response: invoiceDetailSchema },
  'invoice:create-return': { request: invoiceReturnInputSchema, response: invoiceDetailSchema },
  'invoice:create-draft': { request: invoiceInputSchema, response: invoiceDetailSchema },
  'invoice:update-draft': { request: invoiceDraftUpdateSchema, response: invoiceDetailSchema },
  'invoice:approve': { request: invoiceDraftUpdateSchema, response: invoiceDetailSchema },
  'invoice:cancel': { request: invoiceIdRequestSchema, response: invoiceDetailSchema },
  'cash-movement:create-collection': {
    request: cashMovementInputSchema,
    response: cashMovementRecordSchema
  },
  'cash-movement:create-payment': {
    request: cashMovementInputSchema,
    response: cashMovementRecordSchema
  },
  'invoice-payment:create': {
    request: invoicePaymentInputSchema,
    response: invoicePaymentResultSchema
  },
  'quick-sale:complete': {
    request: quickSaleInputSchema,
    response: quickSaleResultSchema
  },
  'invoice-payment:list-by-invoice': {
    request: invoicePaymentListRequestSchema,
    response: invoicePaymentListResponseSchema
  },
  'cash-movement:transfer': {
    request: cashTransferInputSchema,
    response: cashTransferResultSchema
  },
  'cash-movement:list': {
    request: cashMovementListRequestSchema,
    response: cashMovementListResponseSchema
  },
  'cheque:list': { request: chequeListRequestSchema, response: chequeListResponseSchema },
  'cheque:get': { request: chequeGetRequestSchema, response: chequeRecordSchema },
  'cheque:create': { request: chequeInputSchema, response: chequeRecordSchema },
  'cheque:transition': { request: chequeTransitionInputSchema, response: chequeRecordSchema },
  'price-list:list': { request: z.undefined(), response: priceListListResponseSchema },
  'price-list:get': { request: priceListGetRequestSchema, response: priceListDetailSchema },
  'price-list:save': { request: priceListInputSchema, response: priceListDetailSchema },
  'price-list:party-prices': {
    request: partyPricesRequestSchema,
    response: partyPricesResponseSchema
  },
  'price-list:bulk-update': { request: bulkPriceRequestSchema, response: bulkPriceResponseSchema },
  'income-expense:list': {
    request: incomeExpenseListRequestSchema,
    response: incomeExpenseListResponseSchema
  },
  'income-expense:create': {
    request: incomeExpenseInputSchema,
    response: incomeExpenseRecordSchema
  },
  'income-expense:cancel': {
    request: incomeExpenseCancelRequestSchema,
    response: incomeExpenseRecordSchema
  },
  'account-party:get-detail': {
    request: accountPartyDetailRequestSchema,
    response: accountPartyDetailSchema
  },
  'account-movement:list': {
    request: accountMovementListRequestSchema,
    response: accountMovementListResponseSchema
  },
  /** Dönem raporu: gelir, gider, fark, KDV, hesap bazında nakit (FR-43). */
  'report:get-period': { request: periodReportRequestSchema, response: periodReportSchema },
  /** Alacak/borç yaşlandırma (FR-44), rapor tarihine göre. */
  'report:get-aging': { request: agingRequestSchema, response: agingReportSchema },
  /** Gün sonu kasa raporu (FR-35); hesap null ise tüm hesaplar. */
  'report:get-cash-day': { request: cashDayRequestSchema, response: cashDayReportSchema },
  /** Cari özet raporu (FR-49), dönem ve tür/durum süzgeciyle. */
  /** 30 günlük nakit projeksiyonu (FR-46); bugün Türkiye günüdür. */
  'cashflow:get-projection': { request: z.undefined(), response: cashProjectionSchema },
  /** Bildirimler (FR-48): liste ve sayı istendiğinde kurallar değerlendirilir. */
  'notification:list': {
    request: notificationListRequestSchema,
    response: notificationListResponseSchema
  },
  'notification:unread-count': {
    request: z.undefined(),
    response: notificationUnreadResponseSchema
  },
  'notification:mark-read': {
    request: notificationIdRequestSchema,
    response: notificationMarkResponseSchema
  },
  'notification:mark-all-read': {
    request: z.undefined(),
    response: notificationMarkResponseSchema
  },
  /** Ürün özet raporu (FR-49), dönem ve durum süzgeciyle. */
  'report:get-product-summary': {
    request: productSummaryRequestSchema,
    response: productSummaryReportSchema
  },
  'report:get-party-summary': {
    request: partySummaryRequestSchema,
    response: partySummaryReportSchema
  },
  'demo:seed-data': {
    request: z.undefined(),
    response: z.object({
      accountParties: z.number().int(),
      products: z.number().int(),
      cashAccounts: z.number().int(),
      issuedInvoices: z.number().int(),
      draftInvoices: z.number().int(),
      cashMovements: z.number().int()
    })
  },
  'demo:reset-and-seed': {
    request: z.undefined(),
    response: z.object({
      accountParties: z.number().int(),
      products: z.number().int(),
      cashAccounts: z.number().int(),
      issuedInvoices: z.number().int(),
      draftInvoices: z.number().int(),
      cashMovements: z.number().int()
    })
  },
  'dashboard:get-summary': {
    request: dashboardSummaryRequestSchema,
    response: dashboardSummarySchema
  },
  'dashboard:get-recent-activities': { request: z.undefined(), response: recentActivitiesSchema },
  'dashboard:get-charts': { request: z.undefined(), response: dashboardChartsSchema },
  'dashboard:get-upcoming-dues': { request: z.undefined(), response: upcomingDuesSchema },
  'dashboard:get-critical-stock': { request: z.undefined(), response: criticalStockSchema },
  /** Elle (MANUAL) yerel yedek; değişiklik olmasa da alınır. */
  'backup:create-now': { request: z.undefined(), response: backupLogRecordSchema },
  'backup:list': { request: backupListRequestSchema, response: backupListResponseSchema },
  'backup:get-status': { request: z.undefined(), response: backupStatusSchema },
  /** Üst çubuktaki yedek göstergesi: son yerel/Drive yedeği, bekleyenler, eşikler. */
  'backup:get-indicator': { request: z.undefined(), response: backupIndicatorSchema },
  /** Geri yükleme için diskten/USB'den .db.gz dosyası seçtirir (pencere main süreçte). */
  'backup:pick-restore-file': {
    request: z.undefined(),
    response: backupPickRestoreFileResponseSchema
  },
  /** Seçilen yedeği geri yükler; önce mevcut veri yedeklenir, uygulama yeniden başlar. */
  'backup:restore': { request: backupRestoreRequestSchema, response: backupRestoreResponseSchema },
  /** Lisans durumu (deneme, etkinleştirme); oturum açılmadan da okunur (S9-A1.4). */
  'license:get-status': { request: z.undefined(), response: licenseStatusSchema },
  /** Yapıştırılan lisans metnini doğrular ve kaydeder. */
  'license:install-text': {
    request: licenseInstallTextRequestSchema,
    response: licenseInstallResponseSchema
  },
  /** Lisans dosyasını seçtirir (pencere main süreçte), doğrular ve kaydeder. */
  'license:install-file': { request: z.undefined(), response: licenseInstallResponseSchema },
  /** Kilitli ekrandan ayrı örnek veritabanıyla demoyu açar (uygulama yeniden başlar). */
  'license:start-demo': { request: z.undefined(), response: licenseRestartResponseSchema },
  /** Demodan çıkar; uygulama yeniden başlar. */
  'license:exit-demo': { request: z.undefined(), response: licenseRestartResponseSchema },
  /** Lisans isteği: bilgisayar kimliği ve unvanla e-posta taslağını açar (kullanıcı gönderir). */
  'license:request': { request: licenseRequestSchema, response: licenseRequestResponseSchema },
  /** Kilitliyken gerçek verinin yedeğini seçilen klasöre/USB'ye kopyalar (veri rehin alınmaz). */
  'license:save-backup': { request: z.undefined(), response: licenseSaveBackupResponseSchema },
  /** “Hatayı bildir” içeriği: sürüm, işletim sistemi, kurulum kimliği, son günlük satırları. */
  'error-report:get-context': { request: z.undefined(), response: errorReportContextSchema },
  /** Önizlemede gösterilen raporu, kullanıcının onayıyla geliştiriciye e-postayla gönderir. */
  'error-report:send': {
    request: errorReportSendRequestSchema,
    response: errorReportSendResponseSchema
  },
  /** Önizlemedeki raporu kullanıcının seçtiği metin dosyasına kaydeder (elle göndermek için). */
  'error-report:save': {
    request: errorReportSaveRequestSchema,
    response: errorReportSaveResponseSchema
  },
  /** Google hesabını bağlar: sistem tarayıcısında giriş (loopback + PKCE). */
  'google:connect': { request: z.undefined(), response: googleConnectResponseSchema },
  /** Bağlı hesaptan e-posta gönderme izni ister (`gmail.send`); tarayıcıda yeniden onay. */
  'google:enable-mail': { request: z.undefined(), response: googleEnableMailResponseSchema },
  /** Google bağlantısının durumu (bağlı, kapalı, yeniden bağlanmak gerekiyor…). */
  'google:get-status': { request: z.undefined(), response: googleStatusResponseSchema },
  /** Google bağlantısını keser; Drive'daki yedeklere dokunmaz. */
  'google:disconnect': { request: z.undefined(), response: googleDisconnectResponseSchema },
  /** Süren Google girişinden vazgeçer. */
  'google:cancel-connect': { request: z.undefined(), response: googleCancelConnectResponseSchema },
  /** Yedeği kullanıcının seçtiği klasöre/USB'ye kopyalar ve doğrular. */
  'backup:save-to-folder': {
    request: backupSaveToFolderRequestSchema,
    response: backupSaveToFolderResponseSchema
  },
  'stock-movement:list': {
    request: stockMovementListRequestSchema,
    response: stockMovementListResponseSchema
  }
} as const

export type IpcContract = typeof ipcContract
export type IpcChannel = keyof IpcContract
export type IpcRequest<C extends IpcChannel> = z.input<IpcContract[C]['request']>
export type IpcResponse<C extends IpcChannel> = z.output<IpcContract[C]['response']>
