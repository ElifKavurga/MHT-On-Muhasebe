import { describe, expect, it, vi } from 'vitest'
import { BRAND_BLUE, POPUP_SURFACE, applyDesignTokens, designTokens } from './design-tokens'
import { themeConfig } from './theme'

describe('tasarım belirteçleri', () => {
  it('her belirteç --mht- önekli ve boş değildir', () => {
    for (const [name, value] of Object.entries(designTokens)) {
      expect(name.startsWith('--mht-')).toBe(true)
      expect(value.length).toBeGreaterThan(0)
    }
  })

  it('applyDesignTokens her belirteci köke yazar', () => {
    const setProperty = vi.fn()
    applyDesignTokens({ style: { setProperty } } as unknown as HTMLElement)
    expect(setProperty).toHaveBeenCalledTimes(Object.keys(designTokens).length)
    expect(setProperty).toHaveBeenCalledWith('--mht-blue', BRAND_BLUE)
    expect(setProperty).toHaveBeenCalledWith('--mht-popup-bg', POPUP_SURFACE)
  })

  it('antd teması aynı kaynaktan beslenir: marka mavisi ve buz beyaz açılır yüzey', () => {
    expect(themeConfig.token?.colorPrimary).toBe(designTokens['--mht-blue'])
    expect(themeConfig.token?.colorBgElevated).toBe(designTokens['--mht-popup-bg'])
    expect(themeConfig.components?.Modal?.contentBg).toBe(designTokens['--mht-popup-bg'])
  })

  it('açılır menü yüzeyi saf beyaz değildir', () => {
    expect(designTokens['--mht-popup-bg'].toLowerCase()).not.toBe('#ffffff')
    expect(designTokens['--mht-popup-bg'].toLowerCase()).not.toBe('#fff')
  })
})
