import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  type GuardedSession,
  guardSession,
  guardWebContents,
  isAllowedPermission,
  isAppUrl,
  isTrustedSender,
  type RendererSource,
  resolveRendererSource
} from './electron-hardening'

/** S9-A3.1: Electron güvenlik kontrol listesi. */

const ROOT = resolve(__dirname, '../../..')
// Kurulu yolda boşluk ve Türkçe harf olabilir.
const INDEX = resolve('/Programlar/MHT Ön Muhasebe/resources/app.asar/out/renderer/index.html')
const FILE: RendererSource = { kind: 'file', path: INDEX }
const APP = pathToFileURL(INDEX).href
const DEV: RendererSource = { kind: 'url', url: 'http://localhost:5173/' }

describe('arayüz kaynağı', () => {
  const devUrl = 'http://localhost:5173'

  it('geliştirme sunucusu yalnızca paketsiz sürümde ve yerel adreste kullanılır', () => {
    expect(resolveRendererSource({ isPackaged: false, devUrl, indexPath: INDEX })).toEqual(DEV)
    expect(resolveRendererSource({ isPackaged: true, devUrl, indexPath: INDEX })).toEqual(FILE)
    for (const bad of ['https://ornek.com', 'http://ornek.com:5173', 'bozuk', '', undefined]) {
      expect(resolveRendererSource({ isPackaged: false, devUrl: bad, indexPath: INDEX })).toEqual(
        FILE
      )
    }
  })

  it('yalnızca kendi sayfasını tanır', () => {
    expect(isAppUrl(APP, FILE)).toBe(true)
    expect(isAppUrl(`${APP}#/cariler?sayfa=2`, FILE)).toBe(true)
    expect(isAppUrl(APP.replace('index.html', 'baska.html'), FILE)).toBe(false)
    expect(isAppUrl('https://ornek.com/index.html', FILE)).toBe(false)
    expect(isAppUrl(APP.replace('file:///', 'file://sunucu/'), FILE)).toBe(false)
    expect(isAppUrl('data:text/html,x', FILE)).toBe(false)
    expect(isAppUrl('', FILE)).toBe(false)
    expect(isAppUrl('http://localhost:5173/cariler', DEV)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', DEV)).toBe(false)
    expect(isAppUrl(APP, DEV)).toBe(false)
  })
})

describe('IPC gönderen denetimi', () => {
  it('uygulama sayfasının ana çerçevesi kabul edilir', () => {
    expect(isTrustedSender({ url: APP, parent: null }, FILE)).toBe(true)
  })

  it('başka sayfa, alt çerçeve, eksik çerçeve ve bilinmeyen kaynak reddedilir', () => {
    expect(isTrustedSender({ url: 'https://ornek.com', parent: null }, FILE)).toBe(false)
    expect(isTrustedSender({ url: APP, parent: {} }, FILE)).toBe(false)
    expect(isTrustedSender(null, FILE)).toBe(false)
    expect(isTrustedSender({ url: APP, parent: null }, null)).toBe(false)
  })
})

describe('web içeriği korumaları', () => {
  function guarded() {
    const listeners = new Map<
      string,
      (event: { preventDefault: () => void }, url: string) => void
    >()
    let openHandler: (() => { action: 'deny' }) | undefined
    const contents = {
      on: (event: string, listener: (e: { preventDefault: () => void }, url: string) => void) => {
        listeners.set(event, listener)
      },
      setWindowOpenHandler: (handler: () => { action: 'deny' }) => {
        openHandler = handler
      }
    }
    guardWebContents(contents, FILE)
    const prevented = (event: string, url = ''): boolean => {
      const preventDefault = vi.fn()
      listeners.get(event)?.({ preventDefault }, url)
      return preventDefault.mock.calls.length > 0
    }
    return { prevented, open: () => openHandler?.() }
  }

  it('dışarıya gezinme, yeni pencere ve webview engellenir; yeniden yükleme serbesttir', () => {
    const { prevented, open } = guarded()
    expect(prevented('will-navigate', 'https://ornek.com')).toBe(true)
    expect(prevented('will-navigate', 'file:///C:/baska.html')).toBe(true)
    expect(prevented('will-navigate', APP)).toBe(false)
    expect(prevented('will-attach-webview')).toBe(true)
    expect(open()).toEqual({ action: 'deny' })
  })
})

describe('izinler', () => {
  it('yalnızca uygulama sayfasından panoya yazmaya izin verilir', () => {
    expect(isAllowedPermission('clipboard-sanitized-write', APP, FILE)).toBe(true)
    expect(isAllowedPermission('clipboard-sanitized-write', 'https://ornek.com', FILE)).toBe(false)
    for (const permission of ['clipboard-read', 'media', 'geolocation', 'notifications', 'hid']) {
      expect(isAllowedPermission(permission, APP, FILE)).toBe(false)
    }
  })

  it('oturuma istek ve denetim işleyicileri aynı kuralla bağlanır', () => {
    let request: Parameters<GuardedSession['setPermissionRequestHandler']>[0] | undefined
    let check: Parameters<GuardedSession['setPermissionCheckHandler']>[0] | undefined
    guardSession(
      {
        setPermissionRequestHandler: (h) => (request = h),
        setPermissionCheckHandler: (h) => (check = h)
      },
      FILE
    )
    const callback = vi.fn()
    request?.(null, 'media', callback, { requestingUrl: APP })
    request?.(null, 'clipboard-sanitized-write', callback, { requestingUrl: APP })
    expect(callback.mock.calls).toEqual([[false], [true]])
    expect(check?.(null, 'geolocation', 'file:///', { requestingUrl: APP })).toBe(false)
    expect(check?.(null, 'clipboard-sanitized-write', 'file:///', { requestingUrl: APP })).toBe(
      true
    )
  })
})

describe('yapılandırma geriye gitmez', () => {
  const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

  it('ana pencere yalıtımlı ve sandbox içinde; güvenliği kapatan seçenek yok', () => {
    const main = read('src/main/index.ts')
    expect(main).toContain('contextIsolation: true')
    expect(main).toContain('nodeIntegration: false')
    expect(main).toContain('sandbox: true')
    expect(main).toContain('devTools: !app.isPackaged')
    expect(main).not.toMatch(
      /webSecurity: false|allowRunningInsecureContent|experimentalFeatures|enableBlinkFeatures/
    )
  })

  it('tek IPC kayıt noktası vardır ve göndereni denetler', () => {
    const ipc = read('src/main/ipc/index.ts')
    expect(ipc.match(/ipcMain\.(handle|on)\w*\(/g)).toHaveLength(1)
    expect(ipc).toContain('isTrustedSender(event.senderFrame, getAppSource())')
  })

  it('arayüz sayfasının içerik politikası uzak ve satır içi betiğe izin vermez', () => {
    const policy = /Content-Security-Policy"\s+content="([^"]+)"/.exec(
      read('src/renderer/index.html')
    )?.[1]
    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("frame-src 'none'")
    expect(policy).toContain("base-uri 'none'")
    expect(policy).toContain("form-action 'none'")
    expect(policy).not.toMatch(/https?:|\*|unsafe-eval|script-src/)
  })

  it('kurulum paketinde Electron sigortaları kapalı/açık olarak ayarlı', () => {
    const yml = read('electron-builder.yml').replace(/\r/g, '')
    for (const line of [
      'runAsNode: false',
      'enableNodeOptionsEnvironmentVariable: false',
      'enableNodeCliInspectArguments: false',
      'enableEmbeddedAsarIntegrityValidation: true',
      'onlyLoadAppFromAsar: true'
    ]) {
      expect(yml).toContain(`  ${line}\n`)
    }
  })
})
