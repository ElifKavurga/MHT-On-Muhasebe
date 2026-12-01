import { describe, expect, it, vi } from 'vitest'

// Electron modülü testte yüklenmez; yalnızca saf kısayol eşlemesi denenir.
vi.mock('electron', () => ({}))

const { previewShortcut } = await import('./electron-print-renderer')

const key = (
  k: string,
  mods: Partial<Record<'control' | 'alt' | 'shift' | 'meta', boolean>> = {}
) => ({
  type: 'keyDown',
  key: k,
  control: false,
  alt: false,
  shift: false,
  meta: false,
  ...mods
})

describe('önizleme kısayolları', () => {
  it('Ctrl+P yazdırır, Ctrl+S PDF kaydeder, Esc kapatır', () => {
    expect(previewShortcut(key('p', { control: true }))).toBe('print')
    expect(previewShortcut(key('P', { control: true }))).toBe('print')
    expect(previewShortcut(key('s', { control: true }))).toBe('save')
    expect(previewShortcut(key('Escape'))).toBe('close')
  })

  it('başka tuş, ek değiştirici veya tuş bırakma komut değildir', () => {
    expect(previewShortcut(key('p'))).toBeNull()
    expect(previewShortcut(key('s', { control: true, shift: true }))).toBeNull()
    expect(previewShortcut(key('p', { control: true, alt: true }))).toBeNull()
    expect(previewShortcut(key('Escape', { control: true }))).toBeNull()
    expect(previewShortcut({ ...key('s', { control: true }), type: 'keyUp' })).toBeNull()
  })
})
