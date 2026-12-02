import { formatTL } from './currency'

/**
 * Yürüyen bakiye metni: pozitif değer cari borçlu, negatif değer cari alacaklı demektir
 * ("1.200,00 ₺ borç", "300,00 ₺ alacak").
 */
export function balanceText(cents: number): string {
  if (cents === 0) return formatTL(0)
  return cents > 0 ? `${formatTL(cents)} borç` : `${formatTL(-cents)} alacak`
}
