import { describe, expect, it } from 'vitest'
import { SIDEBAR_COLLAPSED_KEY, readSidebarCollapsed, writeSidebarCollapsed } from './sidebar-state'

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  } as unknown as Storage
}

describe('yan menü durumu', () => {
  it('kayıt yoksa menü açık başlar', () => {
    expect(readSidebarCollapsed(fakeStorage())).toBe(false)
    expect(readSidebarCollapsed(undefined)).toBe(false)
  })

  it('yazılan tercih geri okunur', () => {
    const storage = fakeStorage()
    writeSidebarCollapsed(storage, true)
    expect(storage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1')
    expect(readSidebarCollapsed(storage)).toBe(true)
    writeSidebarCollapsed(storage, false)
    expect(readSidebarCollapsed(storage)).toBe(false)
  })

  it('beklenmeyen değer açık sayılır', () => {
    expect(readSidebarCollapsed(fakeStorage({ [SIDEBAR_COLLAPSED_KEY]: 'evet' }))).toBe(false)
  })

  it('depolama hata verirse uygulama bozulmaz', () => {
    const broken = {
      getItem: () => {
        throw new Error('erişim yok')
      },
      setItem: () => {
        throw new Error('erişim yok')
      }
    } as unknown as Storage
    expect(readSidebarCollapsed(broken)).toBe(false)
    expect(() => {
      writeSidebarCollapsed(broken, true)
    }).not.toThrow()
  })
})
