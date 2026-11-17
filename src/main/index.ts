import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import { APP_INFO } from '@shared/constants/app'
import { checkSqlite } from '@main/db/sqlite-check'
import { closeDb, openDb } from '@main/db'
import { registerIpcHandlers } from '@main/ipc'
import { getLogger, initLogging } from '@main/logging'
import { ensureSingleInstance } from '@main/single-instance'

let mainWindow: BrowserWindow | null = null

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
    registerIpcHandlers(db)
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    closeDb()
  })
}
