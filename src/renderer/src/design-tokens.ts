/**
 * Tasarım belirteçleri: arayüzün renk, yüzey ve yarıçap değerlerinin tek kaynağı.
 * `applyDesignTokens` bunları `:root` üzerine CSS değişkeni olarak yazar; `theme.ts` (antd) ve
 * CSS dosyaları aynı değerleri buradan okur. Renk/yarıçap değerini başka yere elle yazma.
 */

export const BRAND_BLUE = '#1550F0'
export const BRAND_NAVY = '#111D2E'

/** Durum renkleri (yalnızca durum için): açık zeminde metin olarak okunur (WCAG AA, 4,5:1). */
/** Başarılı: zemin ve çerçeve canlı yeşil (çamurlaşmasın), yazı ayrı koyu yeşildir. */
export const STATUS_SUCCESS = '#12b04a'
export const STATUS_SUCCESS_TEXT = '#0b6b2c'
export const STATUS_SUCCESS_BG = '#c8f7d8'
export const STATUS_SUCCESS_BORDER = '#5fdc8a'
/** Uyarı: ikon, çerçeve ve zemin için canlı turuncu; yazı rengi ayrıdır (kahverengiye kaçmasın). */
export const STATUS_WARNING = '#e8890c'
export const STATUS_WARNING_TEXT = '#9c3f00'
export const STATUS_ERROR = '#c4161c'

/** Açılır menü, pencere ve çekmece yüzeyi: saf beyaz değil, hafif mavimsi "buz" beyaz. */
export const POPUP_SURFACE = '#f3f6fe'

export const designTokens = {
  /* Marka */
  '--mht-blue': BRAND_BLUE,
  '--mht-navy': BRAND_NAVY,

  /* Zemin: açık mavi taban + bulanık logo renkli lekeler (saf beyaz zemin yok) */
  '--mht-bg': '#e8eefc',
  '--mht-blob-blue': 'rgb(21 80 240 / 0.38)',
  '--mht-blob-sky': 'rgb(111 149 255 / 0.45)',
  '--mht-blob-navy': 'rgb(17 29 46 / 0.16)',
  '--mht-blob-cream': 'rgb(246 233 210 / 0.7)',

  /* Yüzeyler */
  '--mht-sidebar-bg': 'rgb(255 255 255 / 0.55)',
  '--mht-panel-bg': 'rgb(243 246 254 / 0.9)',
  '--mht-panel-border': 'rgb(255 255 255 / 0.75)',
  '--mht-popup-bg': POPUP_SURFACE,

  /* Çizgi ve metin */
  '--mht-border': 'rgb(17 29 46 / 0.12)',
  '--mht-row-line': 'rgb(17 29 46 / 0.08)',
  '--mht-text-muted': '#5f6b7e',

  /* Liste satırı durumları */
  '--mht-row-hover': 'rgb(21 80 240 / 0.06)',
  '--mht-row-selected': 'rgb(21 80 240 / 0.12)',

  /* Etiket (chip) */
  '--mht-chip-blue-bg': 'rgb(21 80 240 / 0.1)',
  '--mht-chip-neutral-bg': 'rgb(17 29 46 / 0.07)',
  '--mht-chip-neutral-text': '#3a4558',

  /* Yarıçap */
  '--mht-radius-control': '8px',
  '--mht-radius-panel': '14px'
} as const

export type DesignTokenName = keyof typeof designTokens

/** `:root` üzerine tüm belirteçleri CSS değişkeni olarak yazar; render'dan önce çağrılır. */
export function applyDesignTokens(
  root: Pick<HTMLElement, 'style'> = document.documentElement
): void {
  for (const [name, value] of Object.entries(designTokens)) {
    root.style.setProperty(name, value)
  }
}
