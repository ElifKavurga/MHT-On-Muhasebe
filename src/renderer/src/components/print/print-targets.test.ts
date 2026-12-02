import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type PrintTarget,
  printTargetCount,
  registerPrintTarget,
  triggerPrint
} from './print-targets'

const cleanups: (() => void)[] = []

function register(over: Partial<PrintTarget> = {}): {
  target: { current: PrintTarget }
  run: ReturnType<typeof vi.fn>
} {
  const run = vi.fn()
  const target = {
    current: { document: { document: 'test-page' as const }, disabled: false, run, ...over }
  }
  cleanups.push(registerPrintTarget(target))
  return { target, run }
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

describe('yazdırılabilir ekran kaydı', () => {
  it('kayıtlı ekran yokken kısayol "none" döner', () => {
    expect(triggerPrint('preview')).toBe('none')
  })

  it('kısayol seçimi (önizleme/PDF) ekrana iletilir', () => {
    const { run } = register()
    expect(triggerPrint('preview')).toBe('started')
    expect(triggerPrint('pdf')).toBe('started')
    expect(run.mock.calls).toEqual([['preview'], ['pdf']])
  })

  it('en son kaydedilen (üstte açılan) ekran çalışır, kapanınca alttaki döner', () => {
    const page = register()
    const modal = register()
    triggerPrint('preview')
    expect(modal.run).toHaveBeenCalledTimes(1)
    expect(page.run).not.toHaveBeenCalled()
    cleanups.pop()?.()
    triggerPrint('pdf')
    expect(page.run).toHaveBeenCalledWith('pdf')
    expect(modal.run).toHaveBeenCalledTimes(1)
  })

  it('üstteki ekran hazır değilse altındakine geçmez, "not-ready" döner', () => {
    const page = register()
    const modal = register({ disabled: true })
    expect(triggerPrint('preview')).toBe('not-ready')
    expect(modal.run).not.toHaveBeenCalled()
    expect(page.run).not.toHaveBeenCalled()
  })

  it('kayıt nesnesi güncellenince yeni belge ve durum kullanılır; sıra bozulmaz', () => {
    const first = register()
    const second = register()
    first.target.current = { ...first.target.current, document: { document: 'invoice', id: 7 } }
    triggerPrint('preview')
    expect(second.run).toHaveBeenCalledTimes(1)
    expect(first.run).not.toHaveBeenCalled()
  })

  it('kayıt kaldırma iki kez çağrılsa da başka kaydı silmez', () => {
    const a = register()
    const b = register()
    const removeB = cleanups.pop()
    removeB?.()
    removeB?.()
    expect(printTargetCount()).toBe(1)
    triggerPrint('preview')
    expect(a.run).toHaveBeenCalledTimes(1)
    expect(b.run).not.toHaveBeenCalled()
  })
})
