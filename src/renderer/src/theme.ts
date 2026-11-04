import { theme, type ThemeConfig } from 'antd'

export const BRAND_BLUE = '#1550F0'
export const BRAND_NAVY = '#111D2E'

/** Açık tema, kompakt yoğunluk; yeşil/turuncu/kırmızı yalnızca durum için antd varsayılanlarında kalır. */
export const themeConfig: ThemeConfig = {
  algorithm: [theme.defaultAlgorithm, theme.compactAlgorithm],
  token: {
    colorPrimary: BRAND_BLUE,
    colorInfo: BRAND_BLUE,
    colorLink: BRAND_BLUE,
    colorTextBase: BRAND_NAVY,
    borderRadius: 6,
    fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif"
  },
  components: {
    Menu: {
      itemBorderRadius: 999,
      itemHeight: 36,
      itemMarginInline: 0,
      itemSelectedBg: BRAND_BLUE,
      itemSelectedColor: '#fff',
      itemHoverBg: '#eef2fb',
      itemActiveBg: '#eef2fb'
    }
  }
}
