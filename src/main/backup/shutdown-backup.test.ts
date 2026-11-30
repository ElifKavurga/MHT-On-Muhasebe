import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { ShutdownResult } from './backup-scheduler'
import { type QuitSource, registerShutdownBackup } from './shutdown-backup'

class FakeApp extends EventEmitter implements QuitSource {
  quit = vi.fn(() => {
    this.requestQuit()
  })
  quitCount = 0

  /** Kapanma isteği: before-quit dinleyicileri engellemezse uygulama kapanır. */
  requestQuit(): boolean {
    const state = { prevented: false }
    this.emit('before-quit', {
      preventDefault: () => {
        state.prevented = true
      }
    })
    if (!state.prevented) this.quitCount++
    return !state.prevented
  }
}

function deferred(): { promise: Promise<ShutdownResult>; resolve: (r: ShutdownResult) => void } {
  let resolve!: (r: ShutdownResult) => void
  const promise = new Promise<ShutdownResult>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('registerShutdownBackup', () => {
  it('ilk kapanışı durdurur, yedek bitince uygulamayı kapatır', async () => {
    const app = new FakeApp()
    const d = deferred()
    const shutdown = vi.fn(() => d.promise)
    registerShutdownBackup(app, () => ({ shutdown }))

    expect(app.requestQuit()).toBe(false)
    expect(shutdown).toHaveBeenCalledTimes(1)
    expect(app.quitCount).toBe(0)

    d.resolve('created')
    await vi.waitFor(() => {
      expect(app.quitCount).toBe(1)
    })
  })

  it('yedek sürerken gelen yeni kapanma isteği ikinci yedek başlatmaz', async () => {
    const app = new FakeApp()
    const d = deferred()
    const shutdown = vi.fn(() => d.promise)
    registerShutdownBackup(app, () => ({ shutdown }))

    app.requestQuit()
    expect(app.requestQuit()).toBe(false)
    expect(shutdown).toHaveBeenCalledTimes(1)
    d.resolve('skipped')
    await vi.waitFor(() => {
      expect(app.quitCount).toBe(1)
    })
  })

  it('yedek hata verse de uygulama kapanır', async () => {
    const app = new FakeApp()
    registerShutdownBackup(app, () => ({ shutdown: () => Promise.reject(new Error('x')) }))
    app.requestQuit()
    await vi.waitFor(() => {
      expect(app.quitCount).toBe(1)
    })
  })

  it('zamanlayıcı kurulmadıysa kapanışı engellemez', () => {
    const app = new FakeApp()
    registerShutdownBackup(app, () => null)
    expect(app.requestQuit()).toBe(true)
  })
})
