/**
 * Electron sertleştirmesi (S9-A3.1, docs/ELECTRON_GUVENLIK_LISTESI.md). Arayüz yalnızca uygulamanın
 * kendi sayfasıdır: başka adrese gezinme, yeni pencere, webview ve izin istekleri reddedilir; IPC
 * yalnızca bu sayfadan kabul edilir. Electron'a doğrudan bağlı değildir, birim test edilebilir.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Arayüzün yüklendiği tek kaynak: paketteki sayfa ya da (yalnızca geliştirmede) yerel sunucu. */
export type RendererSource = { kind: 'file'; path: string } | { kind: 'url'; url: string }

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function parseUrl(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/**
 * Geliştirme sunucusu adresi yalnızca paketsiz sürümde ve yalnızca bu bilgisayarı gösteriyorsa
 * kullanılır; kurulu uygulamada ortam değişkeniyle başka sayfa yükletilemez.
 */
export function resolveRendererSource(options: {
  isPackaged: boolean
  devUrl: string | undefined
  indexPath: string
}): RendererSource {
  const dev = !options.isPackaged && options.devUrl ? parseUrl(options.devUrl) : null
  if (dev && dev.protocol === 'http:' && LOCAL_HOSTS.has(dev.hostname)) {
    return { kind: 'url', url: dev.href }
  }
  return { kind: 'file', path: options.indexPath }
}

function samePath(a: string, b: string): boolean {
  const [x, y] = [resolve(a), resolve(b)]
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y
}

/** Adres uygulamanın kendi sayfası mı? Sorgu ve `#` bölümü dikkate alınmaz. */
export function isAppUrl(url: string, source: RendererSource): boolean {
  const target = parseUrl(url)
  if (!target) return false
  if (source.kind === 'url') return target.origin === new URL(source.url).origin
  if (target.protocol !== 'file:' || target.host !== '') return false
  try {
    // Yol olarak karşılaştırılır: Chromium ile Node boşluk/Türkçe harfi farklı kodlayabilir.
    return samePath(fileURLToPath(target), source.path)
  } catch {
    return false
  }
}

export interface SenderFrame {
  url: string
  parent: unknown
}

/** IPC yalnızca uygulama sayfasının ana çerçevesinden kabul edilir; kaynak bilinmiyorsa reddedilir. */
export function isTrustedSender(
  frame: SenderFrame | null | undefined,
  source: RendererSource | null
): boolean {
  if (!frame || !source || frame.parent) return false
  return isAppUrl(frame.url, source)
}

/** Arayüzün kullandığı tek izin: panoya metin yazma (kurtarma kodunu kopyalama). */
export function isAllowedPermission(
  permission: string,
  requestingUrl: string,
  source: RendererSource
): boolean {
  return permission === 'clipboard-sanitized-write' && isAppUrl(requestingUrl, source)
}

interface Preventable {
  preventDefault: () => void
}

export interface GuardedContents {
  on(event: 'will-navigate', listener: (event: Preventable, url: string) => void): unknown
  on(event: 'will-attach-webview', listener: (event: Preventable) => void): unknown
  setWindowOpenHandler(handler: () => { action: 'deny' }): void
}

/** Her yeni web içeriğine uygulanır (ana pencere, önizleme, PDF penceresi). */
export function guardWebContents(contents: GuardedContents, source: RendererSource): void {
  contents.on('will-navigate', (event, url) => {
    // Kendi sayfasının yeniden yüklenmesi serbesttir (geliştirmede tam yenileme).
    if (!isAppUrl(url, source)) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

export interface GuardedSession {
  setPermissionRequestHandler(
    handler: (
      contents: unknown,
      permission: string,
      callback: (granted: boolean) => void,
      details: { requestingUrl?: string }
    ) => void
  ): void
  setPermissionCheckHandler(
    handler: (
      contents: unknown,
      permission: string,
      requestingOrigin: string,
      details: { requestingUrl?: string }
    ) => boolean
  ): void
}

/** Ana pencerenin oturumunda panoya yazma dışındaki bütün izinler reddedilir. */
export function guardSession(session: GuardedSession, source: RendererSource): void {
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(isAllowedPermission(permission, details.requestingUrl ?? '', source))
  })
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) =>
    isAllowedPermission(permission, details.requestingUrl ?? requestingOrigin, source)
  )
}

let appSource: RendererSource | null = null

/** Açılışta bir kez, pencere ve IPC kurulmadan önce çağrılır. */
export function setAppSource(source: RendererSource): void {
  appSource = source
}

export function getAppSource(): RendererSource | null {
  return appSource
}
