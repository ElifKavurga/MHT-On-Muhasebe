import type Database from 'better-sqlite3'
import { app, BrowserWindow, dialog, net, safeStorage, shell } from 'electron'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { APP_INFO } from '@shared/constants/app'
import { BACKUP_DIR_NAME, removeStaleTempFiles } from '@main/backup/backup-engine'
import { BackupScheduler } from '@main/backup/backup-scheduler'
import { completePendingRestore } from '@main/backup/restore-complete'
import { registerShutdownBackup } from '@main/backup/shutdown-backup'
import { BackupService } from '@main/services/backup-service'
import { DOWNLOAD_DIR_NAME } from '@main/services/setup-restore-service'
import { checkSqlite } from '@main/db/sqlite-check'
import { closeDb, getDbPath, openDb } from '@main/db'
import { describeGoogleConfig, getGoogleConfig } from '@main/google/google-config'
import { GoogleTokenStore, TOKEN_FILE_NAME } from '@main/google/token-store'
import { registerIpcHandlers } from '@main/ipc'
import { getLogger, initLogging } from '@main/logging'
import { ensureSingleInstance } from '@main/single-instance'
import { ElectronPrintRenderer } from '@main/print/electron-print-renderer'

let mainWindow: BrowserWindow | null = null
let backupScheduler: BackupScheduler | null = null
let backupService: BackupService | null = null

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

/** Geri yüklemeden sonra: yanıt arayüze ulaşsın diye kısa bekleyip uygulamayı yeniden başlatır. */
function relaunchSoon(): void {
  setTimeout(() => {
    app.relaunch()
    // `exit` before-quit/will-quit olaylarını çalıştırmaz; kapanış yedeği zaten atlanır.
    app.exit(0)
  }, 300)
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

function createWindow(): void {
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
      sandbox: true
    }
  })

  mainWindow = win
  win.on('closed', () => {
    mainWindow = null
  })
  win.once('ready-to-show', () => {
    win.show()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Kilit alınamazsa bu örnek kapanır; veritabanı ve pencere yalnızca ilk örnekte açılır.
if (ensureSingleInstance(app, () => mainWindow)) {
  void app.whenReady().then(() => {
    initLogging()
    getLogger('app').info('Uygulama başlatıldı')
    const googleConfig = getGoogleConfig()
    getLogger('google').info(describeGoogleConfig(googleConfig))
    checkSqlite()
    console.log('SQLite hazır: SELECT 1 başarılı')
    let db: ReturnType<typeof openDb>
    try {
      db = openDb()
    } catch {
      dialog.showErrorBox(
        APP_INFO.name,
        'Veritabanı açılamadı. Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'
      )
      app.quit()
      return
    }
    try {
      // Önceki oturumda yedekten geri yüklendiyse yedek kaydı aktarılır, denetim kaydı yazılır.
      completePendingRestore(db, getDbPath(), getLogger('backup'))
    } catch (err) {
      getLogger('backup').error('Geri yükleme sonrası işlemler tamamlanamadı', { error: err })
    }
    startBackupScheduler(db)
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
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  // Kapanırken veri değiştiyse SHUTDOWN yedeği alınır; en fazla SHUTDOWN_TIMEOUT_MS beklenir.
  registerShutdownBackup(app, () => backupScheduler)

  app.on('will-quit', () => {
    backupScheduler?.stop()
    closeDb()
  })
}
