import { BrowserWindow, dialog, Menu, session as electronSession } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import type { PreviewSavePdf, PrintRenderer } from './print-service'
import { PRINT_TEMP_PREFIX } from './print-temp'

/** Yazdırma pencerelerinin ortak, kalıcı olmayan oturumu (ana pencereden ayrı). */
const PRINT_PARTITION = 'mht-print'

let partitionReady = false

/** O an açık belgelerin geçici dosya adresleri; yalnızca bunlar yüklenebilir. */
const allowedUrls = new Set<string>()

/**
 * Yazdırma oturumunda yalnızca belgenin kendi geçici dosyası ve `data:` adresleri yüklenir; başka her
 * istek (http, https, başka dosya) iptal edilir. CSP'ye ek ikinci savunma hattıdır.
 */
function printSession(): Electron.Session {
  const ses = electronSession.fromPartition(PRINT_PARTITION)
  if (!partitionReady) {
    ses.webRequest.onBeforeRequest((details, callback) => {
      const ok = details.url.startsWith('data:') || allowedUrls.has(details.url)
      callback({ cancel: !ok })
    })
    ses.setPermissionRequestHandler((_wc, _permission, callback) => {
      callback(false)
    })
    partitionReady = true
  }
  return ses
}

const PDF_UNEXPECTED_MESSAGE = 'PDF kaydedilemedi. Tekrar deneyin.'

export type PreviewCommand = 'print' | 'save' | 'close'
type PreviewCommands = Record<PreviewCommand, () => void>

/** Önizleme penceresi kısayolları: Ctrl+P yazdır, Ctrl+S PDF kaydet, Esc kapat. */
export function previewShortcut(input: {
  type: string
  key: string
  control: boolean
  alt: boolean
  shift: boolean
  meta: boolean
}): PreviewCommand | null {
  if (input.type !== 'keyDown' || input.alt || input.shift || input.meta) return null
  const key = input.key.toLowerCase()
  if (input.control) return key === 'p' ? 'print' : key === 's' ? 'save' : null
  return key === 'escape' ? 'close' : null
}

/** Menü kısayolları yalnızca gösterir (`registerAccelerator: false`); tuşlar `previewShortcut`'ta. */
function previewMenu(commands: PreviewCommands): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'Dosya',
      submenu: [
        {
          label: 'Yazdır…',
          accelerator: 'CmdOrCtrl+P',
          registerAccelerator: false,
          click: commands.print
        },
        {
          label: 'PDF olarak kaydet…',
          accelerator: 'CmdOrCtrl+S',
          registerAccelerator: false,
          click: commands.save
        },
        { type: 'separator' },
        { label: 'Kapat', accelerator: 'Esc', registerAccelerator: false, click: commands.close }
      ]
    },
    {
      label: 'Görünüm',
      submenu: [
        { label: 'Yakınlaştır', role: 'zoomIn' },
        { label: 'Uzaklaştır', role: 'zoomOut' },
        { label: 'Gerçek boyut', role: 'resetZoom' }
      ]
    }
  ])
}

const PAGE_OPTIONS = {
  pageSize: 'A4',
  printBackground: true,
  // Kenar boşlukları belgenin `@page` kuralından gelir.
  preferCSSPageSize: true
} as const

export interface ElectronPrintRendererOptions {
  /** Önizlemenin bağlanacağı ana pencere (yoksa bağımsız açılır). */
  parent: () => BrowserWindow | null
  log?: Logger
}

/**
 * Electron üzerinde yazdırma (S7-A1.1). HTML geçici bir dosyaya yazılıp betiksiz, preload'suz,
 * sandbox'lı pencerede açılır; gezinme ve yeni pencere engellenir. PDF gizli pencerede `printToPDF`
 * ile üretilir. Önizleme penceresinin menüsü: Yazdır (Ctrl+P), PDF olarak kaydet (Ctrl+S), Kapat (Esc).
 */
export class ElectronPrintRenderer implements PrintRenderer {
  private readonly log: Logger

  constructor(private readonly options: ElectronPrintRendererOptions) {
    this.log = options.log ?? noopLogger
  }

  async toPdf(html: string): Promise<Buffer> {
    const win = this.createWindow({ show: false })
    const file = this.writeTemp(html)
    try {
      await win.loadURL(file.url)
      return await win.webContents.printToPDF(PAGE_OPTIONS)
    } finally {
      file.dispose()
      win.destroy()
    }
  }

  async openPreview(html: string, title: string, savePdf: PreviewSavePdf): Promise<void> {
    const parent = this.options.parent() ?? undefined
    const win = this.createWindow({
      show: false,
      title: `${title} - önizleme`,
      width: 940,
      height: 1000,
      minWidth: 640,
      minHeight: 480,
      parent
    })
    const file = this.writeTemp(html)
    win.on('closed', () => {
      file.dispose()
    })
    // Sayfa başlığı pencere adını değiştirmesin.
    win.on('page-title-updated', (event) => {
      event.preventDefault()
    })
    const commands = this.previewCommands(win, savePdf)
    win.setMenu(previewMenu(commands))
    // Kısayollar tek yerde ele alınır; menü yalnızca gösterir (çift tetiklenmez).
    win.webContents.on('before-input-event', (event, input) => {
      const command = previewShortcut(input)
      if (command) {
        event.preventDefault()
        commands[command]()
      }
    })
    win.once('ready-to-show', () => {
      win.show()
    })
    try {
      await win.loadURL(file.url)
    } catch (err) {
      win.destroy()
      throw err
    }
  }

  private previewCommands(win: BrowserWindow, savePdf: PreviewSavePdf): PreviewCommands {
    const print = (): void => {
      win.webContents.print({ silent: false, printBackground: true }, (success, reason) => {
        // Kullanıcının vazgeçmesi hata değildir.
        if (!success && !/cancel/i.test(reason)) {
          this.log.warn('Yazdırma tamamlanamadı', { code: reason })
          void dialog.showMessageBox(win, {
            type: 'error',
            title: 'Yazdırma',
            message: 'Belge yazıcıya gönderilemedi. Yazıcının açık ve bağlı olduğunu kontrol edin.'
          })
        }
      })
    }
    const save = (): void => {
      savePdf().then(
        (result) => {
          if (result.status === 'saved') {
            void dialog.showMessageBox(win, {
              type: 'info',
              title: 'PDF',
              message: `PDF kaydedildi: ${result.fileName}`
            })
          }
        },
        (err: unknown) => {
          void dialog.showMessageBox(win, {
            type: 'error',
            title: 'PDF',
            // Yalnızca kullanıcıya yönelik iş hatası gösterilir; beklenmeyen hata ayrıntısı gösterilmez.
            message: err instanceof AppError ? err.message : PDF_UNEXPECTED_MESSAGE
          })
        }
      )
    }
    const close = (): void => {
      win.close()
    }
    return { print, save, close }
  }

  private createWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
    const win = new BrowserWindow({
      ...options,
      autoHideMenuBar: false,
      webPreferences: {
        session: printSession(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        javascript: false,
        webSecurity: true,
        spellcheck: false
      }
    })
    win.webContents.on('will-navigate', (event) => {
      event.preventDefault()
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    return win
  }

  /** Belgeyi geçici klasöre yazar; yalnızca bu dosyanın adresi yüklenebilir. */
  private writeTemp(html: string): { url: string; dispose: () => void } {
    const dir = mkdtempSync(join(tmpdir(), PRINT_TEMP_PREFIX))
    const path = join(dir, 'belge.html')
    writeFileSync(path, html, 'utf8')
    const url = pathToFileURL(path).href
    allowedUrls.add(url)
    return {
      url,
      dispose: () => {
        allowedUrls.delete(url)
        try {
          rmSync(dir, { recursive: true, force: true })
        } catch (err) {
          this.log.warn('Yazdırma geçici dosyası silinemedi', { error: err })
        }
      }
    }
  }
}
