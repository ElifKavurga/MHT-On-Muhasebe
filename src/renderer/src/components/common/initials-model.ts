/** Baş harf rozeti: ad → en çok iki harf ve addan türeyen sabit renk çifti. */

export interface BadgeColors {
  bg: string
  fg: string
}

/** Zemin açık ton, yazı koyu ton; her çift açık yüzeyde okunur (AA). Durum renkleriyle karışmaması
 *  için rozet renkleri yalnızca ayırt etme amaçlıdır, durum anlamı taşımaz. */
export const BADGE_PALETTE: readonly BadgeColors[] = [
  { bg: '#e3ebff', fg: '#1550f0' },
  { bg: '#fdebdd', fg: '#9a4608' },
  { bg: '#ddf2e5', fg: '#17612f' },
  { bg: '#eae5fd', fg: '#4f35b0' },
  { bg: '#fde6ec', fg: '#a02a47' },
  { bg: '#e0f3f7', fg: '#0b5a6b' }
]

const FALLBACK_COLORS: BadgeColors = { bg: '#e3ebff', fg: '#1550f0' }

/** "Anadolu Elektronik A.Ş." → "AE"; tek sözcük → ilk iki harf; boş ad → "?". */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w))
  if (words.length === 0) return '?'
  const letters = (w: string): string[] => Array.from(w.replace(/[^\p{L}\p{N}]/gu, ''))
  const first = words[0] ?? ''
  const pick =
    words.length === 1
      ? letters(first).slice(0, 2)
      : [letters(first)[0] ?? '', letters(words[1] ?? '')[0] ?? '']
  const text = pick.join('')
  return text === '' ? '?' : text.toLocaleUpperCase('tr-TR')
}

/** Aynı ad her zaman aynı renk çiftini alır. */
export function badgeColorsOf(name: string): BadgeColors {
  let hash = 0
  for (const ch of name.trim().toLocaleLowerCase('tr-TR')) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  }
  return BADGE_PALETTE[hash % BADGE_PALETTE.length] ?? FALLBACK_COLORS
}
