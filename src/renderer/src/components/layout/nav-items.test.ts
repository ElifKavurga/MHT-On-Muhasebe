import { describe, expect, it } from 'vitest'
import { DEFAULT_NAV_KEY, NAV_ITEMS } from './nav-items'

describe('varsayılan sayfa', () => {
  it('Özet menü öğesidir ve listenin ilkidir', () => {
    expect(DEFAULT_NAV_KEY).toBe('ozet')
    expect(NAV_ITEMS[0]).toEqual({ key: DEFAULT_NAV_KEY, label: 'Özet' })
  })
})
