/**
 * Para birimi yardımcıları. Para tam sayı kuruş olarak saklanır; burada hiçbir hesap
 * kayan nokta ile yapılmaz, yalnızca tam sayı ve metin işlemleri kullanılır.
 */

const CURRENCY_SYMBOL = '₺'

export interface FormatTLOptions {
  /** `false` ise "₺" eklenmez (sütun başlığında birim belirtilen tablolar için). */
  symbol?: boolean
}

/** Tam sayı kuruşu Türkçe biçime çevirir: 123450 -> "1.234,50 ₺". */
export function formatTL(cents: number, options: FormatTLOptions = {}): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('Tutar tam sayı kuruş olmalı')
  }
  const negative = cents < 0
  const abs = Math.abs(cents)
  const remainder = abs % 100
  const lira = (abs - remainder) / 100
  const grouped = String(lira).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const number = `${negative ? '-' : ''}${grouped},${String(remainder).padStart(2, '0')}`
  return options.symbol === false ? number : `${number} ${CURRENCY_SYMBOL}`
}

// Binlik ayraç nokta (üç haneli gruplar), ondalık ayraç virgül. Başında/sonunda ₺ veya TL olabilir.
const TL_PATTERN = /^([+-])?(\d{1,3}(?:\.\d{3})+|\d*)(?:,(\d+))?$/
const MAX_INTEGER_DIGITS = 14

function toCents(
  sign: string | undefined,
  integerDigits: string,
  fractionDigits: string
): number | null {
  if (integerDigits === '' && fractionDigits === '') return null
  if (integerDigits.length > MAX_INTEGER_DIGITS) return null
  const lira = integerDigits === '' ? 0 : Number(integerDigits)
  const kurus = Number((fractionDigits + '00').slice(0, 2))
  // Üçüncü ondalık hane 5 veya büyükse kuruşa yukarı yuvarlanır (sıfırdan uzağa).
  const roundUp = fractionDigits.length > 2 && (fractionDigits[2] ?? '0') >= '5' ? 1 : 0
  const total = lira * 100 + kurus + roundUp
  if (!Number.isSafeInteger(total)) return null
  if (total === 0) return 0
  return sign === '-' ? -total : total
}

/**
 * Kullanıcı girdisini kuruşa çevirir; geçersizse `null` döner.
 * Metin Türkçe biçimdedir: "1.250,50", "12,5", "12", "₺ 12,50", "12,50 TL".
 * Noktalı ondalık ("12.50") belirsiz olduğu için kabul edilmez.
 * Sayı girdisi TL kabul edilir; yuvarlama ondalık gösterim üzerinden yapıldığı için
 * 1.005 -> 101 kuruş gibi sonuçlar kayan nokta hatasından etkilenmez.
 */
export function tryParseTLToCents(amount: string | number): number | null {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || Math.abs(amount) >= 1e14) return null
    const match = /^(-)?(\d+)\.(\d+)$/.exec(amount.toFixed(10))
    if (!match) return null
    return toCents(match[1], match[2] ?? '', match[3] ?? '')
  }
  const text = amount.replace(/₺|TL/gi, '').trim()
  const match = TL_PATTERN.exec(text)
  if (!match) return null
  return toCents(match[1], (match[2] ?? '').replace(/\./g, ''), match[3] ?? '')
}

/** `tryParseTLToCents` ile aynıdır; geçersiz girdide `RangeError` fırlatır. */
export function parseTLToCents(amount: string | number): number {
  const cents = tryParseTLToCents(amount)
  if (cents === null) throw new RangeError('Geçersiz tutar')
  return cents
}
