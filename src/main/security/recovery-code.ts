import { randomInt } from 'node:crypto'

/** Karışan karakterler (0/O, 1/I/L) çıkarılmış 31 karakterlik, okunabilir alfabe. */
export const RECOVERY_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const GROUPS = 3
const GROUP_LENGTH = 4
const PREFIX = 'MHT'

/** Biçim: `MHT-XXXX-XXXX-XXXX`; 12 karakter, yaklaşık 59 bit entropi. */
export function generateRecoveryCode(random: (max: number) => number = randomInt): string {
  const groups: string[] = []
  for (let g = 0; g < GROUPS; g++) {
    let group = ''
    for (let i = 0; i < GROUP_LENGTH; i++) {
      group += RECOVERY_CODE_ALPHABET.charAt(random(RECOVERY_CODE_ALPHABET.length))
    }
    groups.push(group)
  }
  return `${PREFIX}-${groups.join('-')}`
}

/**
 * Kurtarma kodunun hash'e giren kanonik biçimi: büyük harf, tire/boşluksuz, `MHT` öneksiz
 * 12 karakter. Kullanıcı kodu küçük harfle, tiresiz veya boşluklu girse de aynı sonuç çıkar.
 * Hem kayıt hem de ileride doğrulama aynı fonksiyonu kullanmalıdır.
 */
export function normalizeRecoveryCode(input: string): string {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return compact.startsWith(PREFIX) && compact.length === PREFIX.length + GROUPS * GROUP_LENGTH
    ? compact.slice(PREFIX.length)
    : compact
}
