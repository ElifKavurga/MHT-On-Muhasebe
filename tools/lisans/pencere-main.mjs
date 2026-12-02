/**
 * Lisans üretici penceresi (S9-A1.6, geliştirici aracı): `npm run lisans:pencere`.
 * Küçük bir Electron penceresi: bilgisayar kimliği + müşteri adı + parola → lisans üretir.
 * Uygulamanın kendisinden ayrıdır (kendi kullanıcı verisi klasörü), ana pakete girmez.
 * Yalnızca yerel dosyalarla çalışır; ağ, uzak içerik yok.
 */
import { app, BrowserWindow, clipboard, ipcMain } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_MAJOR, produceFromFiles } from './lisans-uret.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// Uygulamanın verisine karışmasın.
app.setName('MHT Lisans Araci')

function fail(message) {
  return { ok: false, message }
}

ipcMain.handle('lisans:uret', (_event, request) => {
  const r = request ?? {}
  if (
    typeof r.machineId !== 'string' ||
    typeof r.customer !== 'string' ||
    typeof r.passphrase !== 'string'
  ) {
    return fail('İstek geçersiz.')
  }
  const major = r.major === undefined || r.major === '' ? DEFAULT_MAJOR : Number(r.major)
  try {
    const result = produceFromFiles({
      passphrase: r.passphrase,
      machineId: r.machineId,
      customer: r.customer,
      majorVersion: major
    })
    return {
      ok: true,
      lisansNo: result.license.lisansNo,
      text: result.text,
      file: result.file,
      repeated: result.repeated
    }
  } catch (err) {
    // Parola ve anahtar bilgisi hata metnine girmez; mesajlar araçta yazılmış sabit metinlerdir.
    return fail(err instanceof Error ? err.message : 'Lisans üretilemedi.')
  }
})

ipcMain.handle('lisans:kopyala', (_event, text) => {
  if (typeof text !== 'string' || text.length > 20_000) return false
  clipboard.writeText(text)
  return true
})

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 560,
    height: 640,
    title: 'MHT lisans üretici',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, 'pencere-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  void win.loadFile(join(here, 'pencere.html'))
})

app.on('window-all-closed', () => app.quit())
