import type { ShutdownResult } from './backup-scheduler'

/** Electron `app` nesnesinin kapanış için gereken kısmı (testte sahtesi verilir). */
export interface QuitSource {
  on(event: 'before-quit', listener: (event: { preventDefault(): void }) => void): unknown
  quit(): void
}

export interface ShutdownBackupTarget {
  shutdown(): Promise<ShutdownResult>
}

/**
 * İlk kapanma isteğinde çıkışı durdurur, kapanış yedeğini bekler, sonra uygulamayı yeniden kapatır.
 * Yedek sürerken gelen yeni kapanma istekleri ikinci yedek başlatmaz; yedek hatası kapanışı engellemez.
 */
export function registerShutdownBackup(
  app: QuitSource,
  getTarget: () => ShutdownBackupTarget | null
): void {
  let phase: 'open' | 'backing-up' | 'done' = 'open'
  app.on('before-quit', (event) => {
    if (phase === 'done') return
    const target = getTarget()
    if (!target) return
    event.preventDefault()
    if (phase === 'backing-up') return
    phase = 'backing-up'
    void target
      .shutdown()
      .catch(() => 'failed' as const)
      .then(() => {
        phase = 'done'
        app.quit()
      })
  })
}
