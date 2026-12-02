import { describe, expect, it } from 'vitest'
import {
  BRAND_BLUE,
  BRAND_NAVY,
  POPUP_SURFACE,
  STATUS_ERROR,
  STATUS_SUCCESS_BG,
  STATUS_SUCCESS_TEXT,
  STATUS_WARNING_TEXT,
  designTokens
} from './design-tokens'

/** WCAG 2.1 AA kontrast denetimi (S8-A5.2): normal metin için en az 4,5:1. */

type Rgb = readonly [number, number, number]

function parse(color: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (hex?.[1]) {
    const n = parseInt(hex[1], 16)
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 }
  }
  const m = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(color)
  if (!m) throw new Error(`Renk çözülemedi: ${color}`)
  return {
    rgb: [Number(m[1]), Number(m[2]), Number(m[3])],
    alpha: m[4] === undefined ? 1 : Number(m[4])
  }
}

/** `top` rengini `bottom` üzerine alfa ile bindirir. */
function over(top: string, bottom: Rgb): Rgb {
  const { rgb, alpha } = parse(top)
  const mix = (t: number, b: number): number => Math.round(t * alpha + b * (1 - alpha))
  return [mix(rgb[0], bottom[0]), mix(rgb[1], bottom[1]), mix(rgb[2], bottom[2])]
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number): number => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function ratio(a: Rgb, b: Rgb): number {
  const [la, lb] = [luminance(a), luminance(b)]
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const solid = (c: string): Rgb => parse(c).rgb
const base = solid(designTokens['--mht-bg'])
/** Panel, zeminin (en kötü durumda lacivert leke dahil) üzerinde yarı saydam durur. */
const panel = over(designTokens['--mht-panel-bg'], base)
const popup = solid(POPUP_SURFACE)
const sidebar = over(designTokens['--mht-sidebar-bg'], base)
const navy = solid(BRAND_NAVY)
const blue = solid(BRAND_BLUE)
const white: Rgb = [255, 255, 255]

const cases: [string, Rgb, Rgb][] = [
  ['durum: başarılı metin / başarılı zemin', solid(STATUS_SUCCESS_TEXT), solid(STATUS_SUCCESS_BG)],
  ['durum: başarılı metin / panel', solid(STATUS_SUCCESS_TEXT), panel],
  ['durum: uyarı metin / panel', solid(STATUS_WARNING_TEXT), panel],
  ['durum: hata metin / panel', solid(STATUS_ERROR), panel],
  ['durum: uyarı metin / açılır yüzey', solid(STATUS_WARNING_TEXT), popup],
  ['lacivert metin / panel', navy, panel],
  ['lacivert metin / açılır yüzey', navy, popup],
  ['lacivert metin / yan menü', navy, sidebar],
  ['soluk metin / panel', solid(designTokens['--mht-text-muted']), panel],
  ['soluk metin / açılır yüzey', solid(designTokens['--mht-text-muted']), popup],
  ['ikincil metin (%65 lacivert) / panel', over('rgb(17 29 46 / 0.65)', panel), panel],
  ['mavi bağlantı / panel', blue, panel],
  ['mavi bağlantı / açılır yüzey', blue, popup],
  ['beyaz / mavi düğme', white, blue],
  ['mavi etiket / etiket zemini', blue, over(designTokens['--mht-chip-blue-bg'], panel)],
  [
    'nötr etiket / etiket zemini',
    solid(designTokens['--mht-chip-neutral-text']),
    over(designTokens['--mht-chip-neutral-bg'], panel)
  ],
  ['mavi metin / seçili satır', blue, over(designTokens['--mht-row-selected'], panel)]
]

describe('kontrast (WCAG AA, 4,5:1)', () => {
  it.each(cases)('%s', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
})
