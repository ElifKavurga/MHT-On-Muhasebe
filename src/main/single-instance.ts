/** Tek uygulama örneği mantığı; Electron'a doğrudan bağlı olmadığı için birim test edilebilir. */

export interface SingleInstanceApp {
  requestSingleInstanceLock(): boolean
  quit(): void
  on(event: 'second-instance', listener: () => void): unknown
}

export interface FocusableWindow {
  isDestroyed(): boolean
  isMinimized(): boolean
  isVisible(): boolean
  restore(): void
  show(): void
  focus(): void
}

/** İkinci açılışta mevcut pencereyi öne getirir: simge durumundaysa geri yükler, odaklar. */
export function focusExistingWindow(win: FocusableWindow | null | undefined): void {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  if (!win.isVisible()) win.show()
  win.focus()
}

/**
 * Kilidi almayı dener. Alınamazsa (uygulama zaten açık) bu örnek kapatılır ve `false` döner;
 * çağıran başlatma işlemine devam etmemelidir. Alınırsa ikinci açılış denemelerinde
 * `getWindow()` ile alınan ana pencere öne getirilir.
 */
export function ensureSingleInstance(
  app: SingleInstanceApp,
  getWindow: () => FocusableWindow | null | undefined
): boolean {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return false
  }
  app.on('second-instance', () => {
    focusExistingWindow(getWindow())
  })
  return true
}
