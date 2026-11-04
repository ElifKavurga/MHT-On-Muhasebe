/* eslint-disable @typescript-eslint/unbound-method -- vi.fn() alanları üzerinde doğrudan assertion yapılır */
import { describe, expect, it, vi } from 'vitest'
import {
  type FocusableWindow,
  type SingleInstanceApp,
  ensureSingleInstance,
  focusExistingWindow
} from './single-instance'

function fakeApp(lock: boolean): SingleInstanceApp & { trigger: () => void } {
  let listener: (() => void) | undefined
  return {
    requestSingleInstanceLock: vi.fn(() => lock),
    quit: vi.fn(),
    on: vi.fn((_event: 'second-instance', l: () => void) => {
      listener = l
    }),
    trigger: () => {
      listener?.()
    }
  }
}

function fakeWindow(state: { minimized?: boolean; visible?: boolean; destroyed?: boolean } = {}) {
  return {
    isDestroyed: vi.fn(() => state.destroyed ?? false),
    isMinimized: vi.fn(() => state.minimized ?? false),
    isVisible: vi.fn(() => state.visible ?? true),
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn()
  } satisfies FocusableWindow
}

describe('ensureSingleInstance', () => {
  it('kilit alınamazsa örneği kapatır ve false döner', () => {
    const app = fakeApp(false)
    expect(ensureSingleInstance(app, () => null)).toBe(false)
    expect(app.quit).toHaveBeenCalledTimes(1)
    expect(app.on).not.toHaveBeenCalled()
  })

  it('kilit alınırsa kapatmaz, second-instance olayını dinler ve true döner', () => {
    const app = fakeApp(true)
    expect(ensureSingleInstance(app, () => null)).toBe(true)
    expect(app.quit).not.toHaveBeenCalled()
    expect(app.on).toHaveBeenCalledWith('second-instance', expect.any(Function))
  })

  it('ikinci açılışta ana pencereyi öne getirir', () => {
    const app = fakeApp(true)
    const win = fakeWindow()
    ensureSingleInstance(app, () => win)
    app.trigger()
    expect(win.focus).toHaveBeenCalledTimes(1)
  })

  it('pencere her olayda yeniden sorgulanır (sonradan oluşan pencere de bulunur)', () => {
    const app = fakeApp(true)
    const win = fakeWindow()
    let current: FocusableWindow | null = null
    ensureSingleInstance(app, () => current)
    app.trigger()
    expect(win.focus).not.toHaveBeenCalled()
    current = win
    app.trigger()
    expect(win.focus).toHaveBeenCalledTimes(1)
  })
})

describe('focusExistingWindow', () => {
  it('simge durumundaki pencereyi geri yükler ve odaklar', () => {
    const win = fakeWindow({ minimized: true })
    focusExistingWindow(win)
    expect(win.restore).toHaveBeenCalledTimes(1)
    expect(win.focus).toHaveBeenCalledTimes(1)
  })

  it('simge durumunda değilse geri yüklemez, yalnızca odaklar', () => {
    const win = fakeWindow({ minimized: false })
    focusExistingWindow(win)
    expect(win.restore).not.toHaveBeenCalled()
    expect(win.focus).toHaveBeenCalledTimes(1)
  })

  it('henüz görünür olmayan pencereyi gösterir', () => {
    const win = fakeWindow({ visible: false })
    focusExistingWindow(win)
    expect(win.show).toHaveBeenCalledTimes(1)
    expect(win.focus).toHaveBeenCalledTimes(1)
  })

  it('pencere yoksa veya yok edilmişse hata vermez', () => {
    expect(() => {
      focusExistingWindow(null)
      focusExistingWindow(undefined)
    }).not.toThrow()
    const dead = fakeWindow({ destroyed: true })
    focusExistingWindow(dead)
    expect(dead.focus).not.toHaveBeenCalled()
  })
})
