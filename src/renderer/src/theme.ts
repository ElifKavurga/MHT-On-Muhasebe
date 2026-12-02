import { theme, type ThemeConfig } from 'antd'
import {
  BRAND_BLUE,
  BRAND_NAVY,
  POPUP_SURFACE,
  STATUS_ERROR,
  STATUS_SUCCESS,
  STATUS_SUCCESS_BG,
  STATUS_SUCCESS_BORDER,
  STATUS_SUCCESS_TEXT,
  STATUS_WARNING,
  STATUS_WARNING_TEXT
} from './design-tokens'

export { BRAND_BLUE, BRAND_NAVY }

/**
 * Açık tema, kompakt yoğunluk. Yeşil/turuncu/kırmızı yalnızca durum için antd varsayılanlarında
 * kalır. Açılır menü, Select, Popover, pencere ve çekmece yüzeyi `colorBgElevated` ile buz beyazdır.
 */
export const themeConfig: ThemeConfig = {
  algorithm: [theme.defaultAlgorithm, theme.compactAlgorithm],
  token: {
    colorPrimary: BRAND_BLUE,
    colorInfo: BRAND_BLUE,
    colorLink: BRAND_BLUE,
    colorSuccess: STATUS_SUCCESS,
    colorSuccessBg: STATUS_SUCCESS_BG,
    colorSuccessBorder: STATUS_SUCCESS_BORDER,
    colorSuccessText: STATUS_SUCCESS_TEXT,
    colorSuccessTextHover: STATUS_SUCCESS_TEXT,
    colorSuccessTextActive: STATUS_SUCCESS_TEXT,
    colorWarning: STATUS_WARNING,
    colorWarningText: STATUS_WARNING_TEXT,
    colorWarningTextHover: STATUS_WARNING_TEXT,
    colorWarningTextActive: STATUS_WARNING_TEXT,
    colorError: STATUS_ERROR,
    colorTextBase: BRAND_NAVY,
    colorBgElevated: POPUP_SURFACE,
    colorBgContainer: '#fafbff',
    colorBorder: '#d5dbe7',
    colorBorderSecondary: '#e3e8f2',
    borderRadius: 8,
    boxShadowSecondary: '0 6px 20px rgb(17 29 46 / 0.12)',
    fontSize: 16,
    fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif"
  },
  components: {
    Menu: {
      itemBorderRadius: 10,
      itemHeight: 36,
      itemMarginInline: 0,
      itemSelectedBg: BRAND_BLUE,
      itemSelectedColor: '#fff',
      itemHoverBg: 'rgb(21 80 240 / 0.06)',
      itemActiveBg: 'rgb(21 80 240 / 0.06)',
      dropdownWidth: 180,
      collapsedWidth: 56
    },
    Button: {
      primaryShadow: 'none',
      defaultShadow: 'none',
      dangerShadow: 'none',
      fontWeight: 500
    },
    Table: {
      headerBg: 'transparent',
      headerColor: '#5f6b7e',
      headerSplitColor: 'transparent',
      borderColor: 'rgb(17 29 46 / 0.08)',
      rowHoverBg: 'rgb(21 80 240 / 0.06)',
      rowSelectedBg: 'rgb(21 80 240 / 0.12)',
      rowSelectedHoverBg: 'rgb(21 80 240 / 0.16)'
    },
    Select: {
      optionSelectedBg: 'rgb(21 80 240 / 0.1)',
      optionActiveBg: 'rgb(21 80 240 / 0.06)'
    },
    Modal: {
      contentBg: POPUP_SURFACE,
      headerBg: POPUP_SURFACE,
      footerBg: POPUP_SURFACE
    },
    Drawer: {
      colorBgElevated: POPUP_SURFACE
    }
  }
}
