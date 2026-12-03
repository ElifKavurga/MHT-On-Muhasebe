import { describe, expect, it } from 'vitest'
import { SHORTCUT_HELP } from './components/shortcuts/help-model'
import { SHORTCUTS, appShortcut } from './shortcuts'

const base = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false }
const ctrl = (key: string) => appShortcut({ ...base, ctrlKey: true, key })

describe('uygulama geneli kısayollar', () => {
  it('Ctrl+K, Ctrl+N, Ctrl+1..9 ve F1', () => {
    expect(ctrl('k')).toEqual({ kind: 'search' })
    expect(ctrl('N')).toEqual({ kind: 'newRecord' })
    expect(ctrl('1')).toEqual({ kind: 'module', index: 0 })
    expect(ctrl('9')).toEqual({ kind: 'module', index: 8 })
    expect(appShortcut({ ...base, key: 'F1' })).toEqual({ kind: 'help' })
  })

  it('Ctrl olmadan, Ctrl+0 veya Shift/Alt/Meta ile komut değildir', () => {
    expect(appShortcut({ ...base, key: 'k' })).toBeNull()
    expect(appShortcut({ ...base, key: '1' })).toBeNull()
    expect(ctrl('0')).toBeNull()
    expect(ctrl('s')).toBeNull()
    expect(appShortcut({ ...base, ctrlKey: true, altKey: true, key: 'k' })).toBeNull()
    expect(appShortcut({ ...base, ctrlKey: true, shiftKey: true, key: 'n' })).toBeNull()
    expect(appShortcut({ ...base, ctrlKey: true, metaKey: true, key: 'k' })).toBeNull()
  })

  it('yardım penceresi merkezi dosyadaki her kısayolu gösterir', () => {
    const text = SHORTCUT_HELP.map((r) => r.keys).join(' ')
    for (const keys of Object.values(SHORTCUTS)) expect(text).toContain(keys)
  })
})
