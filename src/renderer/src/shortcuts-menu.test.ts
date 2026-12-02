import { describe, expect, it } from 'vitest'
import { SHORTCUTS, isToggleMenuShortcut } from './shortcuts'

const base = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, key: 'b' }

describe('yan menü kısayolu', () => {
  it('metin Ctrl+B olarak merkezi dosyada tanımlı', () => {
    expect(SHORTCUTS.toggleMenu).toBe('Ctrl+B')
  })

  it('yalnızca Ctrl+B menüyü değiştirir (büyük/küçük harf fark etmez)', () => {
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true })).toBe(true)
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true, key: 'B' })).toBe(true)
  })

  it('B tek başına ya da başka bileşimler menüyü değiştirmez', () => {
    expect(isToggleMenuShortcut(base)).toBe(false)
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true, shiftKey: true })).toBe(false)
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true, altKey: true })).toBe(false)
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true, metaKey: true })).toBe(false)
    expect(isToggleMenuShortcut({ ...base, ctrlKey: true, key: 'k' })).toBe(false)
  })
})
