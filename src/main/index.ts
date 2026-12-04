import type Database from 'better-sqlite3'
import { app, BrowserWindow, dialog, net, safeStorage, session, shell } from 'electron'
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APP_INFO } from '@shared/constants/app'
import { BACKUP_DIR_NAME, removeStaleTempFiles } from '@main/backup/backup-engine'
import { BackupScheduler } from '@main/backup/backup-scheduler'
import { removeStaleVerifyFiles } from '@main/backup/backup-verify'
import { CHOICE_LATEST, runCorruptionRecovery } from '@main/backup/corruption-recovery'
import { completePendingRestore } from '@main/backup/restore-complete'
import { registerShutdownBackup } from '@main/backup/shutdown-backup'
import { BackupService } from '@main/services/backup-service'
import { DOWNLOAD_DIR_NAME } from '@main/services/setup-restore-service'
import { checkSqlite } from '@main/db/sqlite-check'
import { closeDb, getDbPath, openDb } from '@main/db'
import { DISK_FULL_STARTUP_MESSAGE, isDiskFullError } from './errors/disk-full'
import { DatabaseCorruptError } from '@main/db/integrity'
import { loadMigrations } from '@main/db/migrations-loader'
import { PreMigrationBackupError } from '@main/db/pre-migration-backup'
import { DatabaseTooNewError, DB_TOO_NEW_MESSAGE } from '@main/db/schema-version'
import { describeGoogleConfig, getGoogleConfig } from '@main/google/google-config'
import { GoogleTokenStore, TOKEN_FILE_NAME } from '@main/google/token-store'
import { registerIpcHandlers } from '@main/ipc'
import { getLogger, initLogging } from '@main/logging'
import { ensureSingleInstance } from '@main/single-instance'
import {
  guardSession,
  guardWebContents,
  type RendererSource,
  resolveRendererSource,
  setAppSource
} from '@main/security/electron-hardening'
import { ElectronPrintRenderer } from '@main/print/electron-print-renderer'
import { removeStalePrintDirs } from '@main/print/print-temp'
import { createDemoDatabase, DEMO_DIR_NAME } from '@main/license/demo-database'
import { LicenseActions } from '@main/license/license-actions'
import { isLicenseRequestMailto } from '@main/license/license-request'
import { SettingRepository } from '@main/repositories/setting-repository'
import { COMPANY_SETTING_KEYS } from '@shared/schemas/company'
import { registerLicenseHandlers } from '@main/license/license-handlers'
import { LicenseService } from '@main/license/license-service'
import { LICENSE_PUBLIC_KEY_PEM } from '@main/license/license-public-key'
import { getMachineId } from '@main/license/machine-id'
import { fileBackend, registryBackend, TrialStore } from '@main/license/trial'
import { UserRepository } from '@main/repositories/user-repository'

let mainWindow: BrowserWindow | null = null
let backupScheduler: BackupScheduler | null = null
let backupService: BackupService | null = null
let demoDb: Database.Database | null = null

/** Demo kipinde açmak için komut satırı bayrağı; yalnızca ayrı örnek veritabanını açar. */
const DEMO_ARG = '--mht-demo'
/** Paketli sürümde lisans her zaman denetlenir; geliştirmede yalnızca MHT_FORCE_LICENSE=1 ile (E2E). */
const LICENSE_ENFORCED = app.isPackaged || process.env['MHT_FORCE_LICENSE'] === '1'
const DEMO_REQUESTED = LICENSE_ENFORCED && process.argv.includes(DEMO_ARG)

/** Yedeğin kopyalanacağı klasörü kullanıcıya seçtirir; vazgeçerse null. */
async function chooseBackupFolder(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Yedeğin kaydedileceği klasörü seçin',
    buttonLabel: 'Bu klasöre kaydet',
    properties: ['openDirectory', 'createDirectory']
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

/** Dışa aktarılan listenin kaydedileceği dosyayı seçtirir (önerilen adla); vazgeçerse null. */
async function chooseExportPath(
  defaultName: string,
  format: 'xlsx' | 'csv'
): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    title: 'Dışa aktarılan listeyi kaydet',
    buttonLabel: 'Kaydet',
    defaultPath: join(app.getPath('documents'), defaultName),
    filters:
      format === 'xlsx'
        ? [{ name: 'Excel çalışma kitabı (.xlsx)', extensions: ['xlsx'] }]
        : [{ name: 'CSV (noktalı virgülle ayrılmış)', extensions: ['csv'] }]
  }
  const result = mainWindow
    ? await dialog.showSaveDialog(mainWindow, options)
    : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

/** PDF'in kaydedileceği dosyayı seçtirir (önerilen adla); vazgeçerse null. */
async function choosePdfPath(defaultName: string): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    title: 'PDF olarak kaydet',
    buttonLabel: 'Kaydet',
    defaultPath: join(app.getPath('documents'), defaultName),
    filters: [{ name: 'PDF belgesi (.pdf)', extensions: ['pdf'] }]
  }
  // Önizleme penceresinden çağrılırsa pencere ona bağlanır.
  const owner = BrowserWindow.getFocusedWindow() ?? mainWindow
  const result = owner
    ? await dialog.showSaveDialog(owner, options)
    : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

/** Hata raporu metin dosyasının kaydedileceği yeri seçtirir; vazgeçerse null. */
async function chooseReportPath(defaultName: string): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    title: 'Hata raporunu kaydet',
    buttonLabel: 'Kaydet',
    defaultPath: join(app.getPath('documents'), defaultName),
    filters: [{ name: 'Metin dosyası (.txt)', extensions: ['txt'] }]
  }
  const result = mainWindow
    ? await dialog.showSaveDialog(mainWindow, options)
    : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

/** Geri yüklenecek yedek dosyasını kullanıcıya seçtirir; vazgeçerse null. */
async function chooseRestoreFile(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Geri yüklenecek yedek dosyasını seçin',
    buttonLabel: 'Bu yedeği seç',
    properties: ['openFile'],
    filters: [{ name: 'MHT yedeği (.db.gz)', extensions: ['gz'] }]
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

/** İçe aktarılacak Excel dosyasını seçtirir; vazgeçerse null. */
async function chooseImportFile(kind: 'product' | 'account-party'): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: kind === 'product' ? 'Ürün dosyasını seçin' : 'Cari dosyasını seçin',
    buttonLabel: 'Dosyayı seç',
    properties: ['openFile'],
    filters: [{ name: 'Excel çalışma kitabı (.xlsx)', extensions: ['xlsx'] }]
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

/** Yalnızca Google giriş adresi sistem tarayıcısında açılır; başka adres reddedilir. */
async function openGoogleSignIn(url: string): Promise<void> {
  if (!url.startsWith('https://accounts.google.com/')) throw new Error('beklenmeyen adres')
  await shell.openExternal(url)
}

/** Lisans isteği: yalnızca sabit alıcıya giden mailto sistemin e-posta programında açılır. */
async function openLicenseMail(url: string): Promise<void> {
  if (!isLicenseRequestMailto(url)) throw new Error('beklenmeyen adres')
  await shell.openExternal(url)
}

/** Geri yüklemeden sonra: yanıt arayüze ulaşsın diye kısa bekleyip uygulamayı yeniden başlatır. */
function relaunchSoon(): void {
  setTimeout(() => {
    app.relaunch()
    // `exit` before-quit/will-quit olaylarını çalıştırmaz; kapanış yedeği zaten atlanır.
    app.exit(0)
  }, 300)
}

/** Lisans etkinleştirme / demo geçişi: uygulamayı (demo bayrağıyla ya da bayraksız) yeniden başlatır. */
function restartApp(options: { demo: boolean }): void {
  setTimeout(() => {
    const args = process.argv.slice(1).filter((arg) => arg !== DEMO_ARG)
    if (options.demo) args.push(DEMO_ARG)
    app.relaunch({ args })
    app.exit(0)
  }, 300)
}

/** Lisans dosyasını seçtirir; vazgeçerse null. */
async function chooseLicenseFile(): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Lisans dosyasını seçin',
    buttonLabel: 'Lisansı seç',
    properties: ['openFile'],
    filters: [{ name: 'MHT lisansı (.lisans)', extensions: ['lisans', 'json', 'txt'] }]
  }
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : (result.filePaths[0] ?? null)
}

/** Yedek servisini zamanlayıcısız kurar (kilitli ekrandan yedek kopyalama için). */
function createBackupService(db: Database.Database): BackupService | null {
  try {
    return new BackupService(db, {
      backupDir: join(app.getPath('userData'), BACKUP_DIR_NAME),
      appVersion: app.getVersion(),
      log: getLogger('backup')
    })
  } catch (err) {
    getLogger('backup').error('Yedek servisi kurulamadı', { error: err })
    return null
  }
}

/** Lisans servisini kurar; test geçersiz kılmaları yalnızca paketsiz sürümde geçerlidir. */
function createLicenseService(
  hasData: () => boolean,
  demo: boolean,
  companyTitle: () => string | null = () => null
): LicenseService {
  const userData = app.getPath('userData')
  const testBuild = !app.isPackaged
  const testKey = testBuild ? process.env['MHT_TEST_LICENSE_PUBLIC_KEY'] : undefined
  const skipRegistry =
    process.platform !== 'win32' || (testBuild && process.env['MHT_LICENSE_NO_REGISTRY'] === '1')
  const trial = new TrialStore([
    fileBackend(join(userData, 'lisans-durumu.json')),
    ...(skipRegistry ? [] : [registryBackend()])
  ])
  return new LicenseService({
    enforced: LICENSE_ENFORCED,
    demo,
    appVersion: app.getVersion(),
    publicKeyPem: testKey ? testKey : LICENSE_PUBLIC_KEY_PEM,
    getMachineId,
    licenseFile: join(userData, 'lisans.lisans'),
    trial,
    hasData,
    companyTitle
  })
}

/**
 * Zorla kapanmadan kalan ve veri içeren geçici dosyaları siler: yazdırma belgeleri ve yedek
 * doğrulamasında açılan veritabanı kopyası (veritabanının klasöründe).
 */
function removeSensitiveLeftovers(): void {
  try {
    removeStalePrintDirs(tmpdir())
    removeStaleVerifyFiles(app.getPath('userData'))
  } catch (err) {
    getLogger('app').warn('Kalan geçici dosyalar silinemedi', { error: err })
  }
}

/**
 * Veritabanı bozuk: yedekten dönüş pencereleri. Geri yüklenirse uygulama yeniden başlar, yoksa
 * kapanır. Paketsiz sürümde uçtan uca test seçimi ortam değişkeniyle verir (pencere beklemez).
 */
async function recoverCorruptDatabase(): Promise<void> {
  const log = getLogger('backup')
  const testChoice = app.isPackaged ? undefined : process.env['MHT_TEST_RECOVERY_CHOICE']
  try {
    const result = await runCorruptionRecovery({
      dbPath: getDbPath(),
      backupDir: join(app.getPath('userData'), BACKUP_DIR_NAME),
      appSchemaVersion: Math.max(0, ...loadMigrations().map((m) => m.version)),
      ask: async (message, detail, buttons) => {
        if (testChoice) return testChoice === 'latest' ? CHOICE_LATEST : ''
        const answer = await dialog.showMessageBox({
          type: 'error',
          title: APP_INFO.name,
          message,
          detail,
          buttons,
          defaultId: 0,
          cancelId: buttons.length - 1,
          noLink: true
        })
        return buttons[answer.response] ?? ''
      },
      pickFile: chooseRestoreFile,
      showError: async (message) => {
        await dialog.showMessageBox({ type: 'error', title: APP_INFO.name, message })
      },
      log
    })
    if (result === 'restored') relaunchSoon()
    else app.quit()
  } catch (err) {
    log.error('Bozuk veritabanı için kurtarma çalışmadı', { error: err })
    dialog.showErrorBox(
      APP_INFO.name,
      'Veritabanı bozuk ve yedekten dönüş başlatılamadı. Günlük dosyasına bakın.'
    )
    app.quit()
  }
}

/** Veritabanı açılamadığında (bozukluk dışında) gösterilecek neden ve yapılacak. */
function startupErrorMessage(err: unknown): string {
  if (err instanceof DatabaseTooNewError) return DB_TOO_NEW_MESSAGE
  if (err instanceof PreMigrationBackupError) return err.userMessage
  if (isDiskFullError(err)) return DISK_FULL_STARTUP_MESSAGE
  return 'Veritabanı açılamadı. Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'
}

/**
 * Açılış hatası penceresi. Paketsiz sürümde uçtan uca test pencere beklemez: mesaj
 * `MHT_TEST_STARTUP_ERROR_FILE` ile verilen dosyaya yazılır.
 */
function showStartupError(message: string): void {
  const testFile = app.isPackaged ? undefined : process.env['MHT_TEST_STARTUP_ERROR_FILE']
  if (testFile) writeFileSync(testFile, message, 'utf8')
  else dialog.showErrorBox(APP_INFO.name, message)
}

/** Saatlik yerel yedeği başlatır; yedek kurulamazsa uygulama çalışmaya devam eder. */
function startBackupScheduler(db: Database.Database): void {
  const log = getLogger('backup')
  try {
    const backupDir = join(app.getPath('userData'), BACKUP_DIR_NAME)
    removeStaleTempFiles(backupDir)
    const service = new BackupService(db, {
      backupDir,
      appVersion: app.getVersion(),
      log
    })
    const scheduler = new BackupScheduler(db, service, { log })
    scheduler.start()
    backupScheduler = scheduler
    backupService = service
  } catch (err) {
    log.error('Yedek zamanlayıcısı başlatılamadı', { error: err })
  }
}

/**
 * Pencere ve IPC kurulmadan önce: arayüzün tek kaynağı belirlenir; gezinme, yeni pencere, webview ve
 * izinler kısıtlanır (docs/ELECTRON_GUVENLIK_LISTESI.md).
 */
function hardenElectron(): RendererSource {
  const source = resolveRendererSource({
    isPackaged: app.isPackaged,
    devUrl: process.env['ELECTRON_RENDERER_URL'],
    indexPath: join(__dirname, '../renderer/index.html')
  })
  setAppSource(source)
  app.on('web-contents-created', (_event, contents) => {
    guardWebContents(contents, source)
  })
  guardSession(session.defaultSession, source)
  return source
}

function createWindow(source: RendererSource): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    // Bu boyutun altında tablo ve kart düzeni sıkışır; ekranlar 1024 x 640 için tasarlandı.
    minWidth: 1024,
    minHeight: 640,
    title: APP_INFO.name,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      // Kurulu uygulamada geliştirici araçları açılmaz.
      devTools: !app.isPackaged
    }
  })

  // Electron'un hazır İngilizce menüsü (File, Edit, View, Window) kurulu uygulamada gösterilmez;
  // yazdırma önizlemesi kendi menüsünü kurar.
  if (app.isPackaged) win.removeMenu()

  mainWindow = win
  win.on('closed', () => {
    mainWindow = null
  })
  win.once('ready-to-show', () => {
    win.show()
  })

  if (source.kind === 'url') {
    void win.loadURL(source.url)
  } else {
    void win.loadFile(source.path)
  }
}

/**
 * Demo kipi: gerçek veritabanı hiç açılmaz; her açılışta sıfırlanan ayrı bir örnek veritabanı
 * kullanılır. Yedek zamanlayıcısı, geri yükleme ve Google kapalıdır; oturum kendiliğinden açılır.
 */
async function startDemoMode(
  googleConfig: ReturnType<typeof getGoogleConfig>,
  source: RendererSource
): Promise<void> {
  const log = getLogger('license')
  try {
    const demo = await createDemoDatabase(app.getPath('userData'))
    demoDb = demo.db
    log.info('Demo kipi açıldı (ayrı örnek veritabanı)')
    registerLicenseHandlers(
      new LicenseActions({
        license: createLicenseService(() => false, true),
        backups: null,
        chooseLicenseFile,
        chooseFolder: chooseBackupFolder,
        restart: restartApp,
        openMail: openLicenseMail,
        appVersion: app.getVersion()
      })
    )
    registerIpcHandlers(demo.db, {
      downloadDir: join(app.getPath('userData'), DEMO_DIR_NAME, 'indirilenler'),
      backupScheduler: null,
      backupService: null,
      chooseBackupFolder,
      chooseRestoreFile,
      chooseExportPath,
      chooseImportFile,
      choosePdfPath,
      chooseReportPath,
      printRenderer: new ElectronPrintRenderer({
        parent: () => mainWindow,
        log: getLogger('print')
      }),
      database: null,
      // Demoda Google bağlantısı kapalıdır; gerçek hesapla ilişki kurulmaz.
      google: { enabled: false, reason: googleConfig.enabled ? 'missing' : googleConfig.reason },
      openExternal: openGoogleSignIn,
      isOnline: () => net.isOnline(),
      googleTokens: new GoogleTokenStore(
        join(app.getPath('userData'), DEMO_DIR_NAME, TOKEN_FILE_NAME),
        {
          isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
          encrypt: (plain) => safeStorage.encryptStringAsync(plain),
          decrypt: (encrypted) => safeStorage.decryptStringAsync(encrypted)
        }
      ),
      autoSession: { userId: demo.userId, username: demo.username }
    })
    createWindow(source)
  } catch (err) {
    log.error('Demo kipi açılamadı', { error: err })
    dialog.showErrorBox(
      APP_INFO.name,
      'Demo açılamadı. Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'
    )
    app.quit()
  }
}

// Kilit alınamazsa bu örnek kapanır; veritabanı ve pencere yalnızca ilk örnekte açılır.
if (ensureSingleInstance(app, () => mainWindow)) {
  void app.whenReady().then(async () => {
    initLogging()
    const source = hardenElectron()
    removeSensitiveLeftovers()
    getLogger('app').info('Uygulama başlatıldı')
    const googleConfig = getGoogleConfig()
    getLogger('google').info(describeGoogleConfig(googleConfig))
    checkSqlite()
    console.log('SQLite hazır: SELECT 1 başarılı')
    if (DEMO_REQUESTED) {
      await startDemoMode(googleConfig, source)
      return
    }
    let db: ReturnType<typeof openDb>
    try {
      db = openDb()
    } catch (err) {
      if (err instanceof DatabaseCorruptError) {
        await recoverCorruptDatabase()
        return
      }
      showStartupError(startupErrorMessage(err))
      app.quit()
      return
    }
    try {
      // Önceki oturumda yedekten geri yüklendiyse yedek kaydı aktarılır, denetim kaydı yazılır.
      completePendingRestore(db, getDbPath(), getLogger('backup'))
    } catch (err) {
      getLogger('backup').error('Geri yükleme sonrası işlemler tamamlanamadı', { error: err })
    }
    const license = createLicenseService(
      () => new UserRepository(db).hasUser(),
      false,
      () => new SettingRepository(db).get(COMPANY_SETTING_KEYS.title)
    )
    const locked = (await license.getStatus()).state === 'LOCKED'
    if (locked) {
      // Deneme bitti, lisans yok: yalnızca lisans kanalları açılır; veriye dokunulmaz.
      getLogger('license').info('Lisans yok, deneme bitti: etkinleştirme ekranı')
      registerLicenseHandlers(
        new LicenseActions({
          license,
          backups: createBackupService(db),
          chooseLicenseFile,
          chooseFolder: chooseBackupFolder,
          restart: restartApp,
          openMail: openLicenseMail,
          appVersion: app.getVersion()
        })
      )
      createWindow(source)
      return
    }
    startBackupScheduler(db)
    registerLicenseHandlers(
      new LicenseActions({
        license,
        backups: backupService,
        chooseLicenseFile,
        chooseFolder: chooseBackupFolder,
        restart: restartApp,
        openMail: openLicenseMail,
        appVersion: app.getVersion()
      })
    )
    // Kurulumda Drive'dan indirilip geri yüklenmeyen (yarım kalan) dosyalar.
    const downloadDir = join(app.getPath('userData'), DOWNLOAD_DIR_NAME)
    try {
      rmSync(downloadDir, { recursive: true, force: true })
    } catch (err) {
      getLogger('backup').warn('İndirilen geçici yedekler silinemedi', { error: err })
    }
    registerIpcHandlers(db, {
      downloadDir,
      backupScheduler,
      backupService,
      chooseBackupFolder,
      chooseRestoreFile,
      chooseExportPath,
      chooseImportFile,
      choosePdfPath,
      chooseReportPath,
      printRenderer: new ElectronPrintRenderer({
        parent: () => mainWindow,
        log: getLogger('print')
      }),
      database: { dbPath: getDbPath(), close: closeDb, relaunch: relaunchSoon },
      google: googleConfig,
      openExternal: openGoogleSignIn,
      isOnline: () => net.isOnline(),
      // Windows'ta safeStorage, kullanıcı hesabına bağlı DPAPI şifrelemesi kullanır.
      googleTokens: new GoogleTokenStore(join(app.getPath('userData'), TOKEN_FILE_NAME), {
        isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
        encrypt: (plain) => safeStorage.encryptStringAsync(plain),
        decrypt: (encrypted) => safeStorage.decryptStringAsync(encrypted)
      })
    })
    createWindow(source)
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(source)
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  // Kapanırken veri değiştiyse SHUTDOWN yedeği alınır; en fazla SHUTDOWN_TIMEOUT_MS beklenir.
  registerShutdownBackup(app, () => backupScheduler)

  app.on('will-quit', () => {
    backupScheduler?.stop()
    demoDb?.close()
    closeDb()
  })
}
