import { describe, expect, it } from 'vitest'
import { SHORTCUTS, printShortcut } from './shortcuts'

const key = (
  k: string,
  mods: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>>
) => ({
  key: k,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ...mods
})

describe('yazdırma kısayolları', () => {
  it('merkezi dosyada tanımlıdır', () => {
    expect(SHORTCUTS.print).toBe('Ctrl+P')
    expect(SHORTCUTS.printPdf).toBe('Ctrl+Shift+P')
  })

  it('Ctrl+P önizleme, Ctrl+Shift+P doğrudan PDF', () => {
    expect(printShortcut(key('p', { ctrlKey: true }))).toBe('preview')
    expect(printShortcut(key('P', { ctrlKey: true }))).toBe('preview')
    expect(printShortcut(key('P', { ctrlKey: true, shiftKey: true }))).toBe('pdf')
    expect(printShortcut(key('p', { ctrlKey: true, shiftKey: true }))).toBe('pdf')
  })

  it('Ctrl olmadan, Alt/Meta ile veya başka tuşla komut değildir', () => {
    expect(printShortcut(key('p', {}))).toBeNull()
    expect(printShortcut(key('p', { shiftKey: true }))).toBeNull()
    expect(printShortcut(key('p', { ctrlKey: true, altKey: true }))).toBeNull()
    expect(printShortcut(key('p', { ctrlKey: true, metaKey: true }))).toBeNull()
    expect(printShortcut(key('s', { ctrlKey: true }))).toBeNull()
    expect(printShortcut(key('Control', { ctrlKey: true }))).toBeNull()
  })
})
