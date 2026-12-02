import { divRoundHalfUp } from './average-cost'

/**
 * Toplu fiyat hesabı (S7-A5.3). Yüzde: `valueBp` yüzde × 100 (eksi = indirim); tutar: kuruş. Sonuç
 * `lira` yuvarlamasında en yakın tam liraya (yarım yukarı), aksi halde kuruşa yuvarlanır. Eksiye düşen
 * sonuç `null` döner (reddedilir). Kayan nokta kullanılmaz.
 */
export function newPrice(
  oldPrice: number,
  mode: 'percent' | 'amount',
  value: number,
  rounding: 'kurus' | 'lira'
): number | null {
  let result: number
  if (mode === 'percent') {
    const factor = 10_000 + value
    if (factor < 0) return null
    result = divRoundHalfUp(oldPrice * factor, 10_000)
  } else {
    result = oldPrice + value
  }
  if (result < 0) return null
  return rounding === 'lira' ? divRoundHalfUp(result, 100) * 100 : result
}
