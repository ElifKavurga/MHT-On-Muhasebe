/**
 * Ağırlıklı ortalama maliyet (FR-18). Tutarlar tam sayı kuruş, KDV hariç; tüm bölmeler en yakın
 * kuruşa, yarım yukarı yuvarlanır (kullanıcı kararı 02.12.2026). Kayan nokta kullanılmaz.
 */

/** a / b, negatif olmayan tam sayılar için en yakın tam sayı, yarım yukarı. */
export function divRoundHalfUp(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b))
}

/**
 * Stok girişinden sonraki ortalama maliyet. Eldeki stok sıfır veya eksiyse (ilk alış dahil) ortalama
 * doğrudan girişin birim maliyeti olur.
 */
export function nextAverageCost(
  onHand: number,
  currentCost: number,
  inQuantity: number,
  inUnitCost: number
): number {
  if (onHand <= 0) return inUnitCost
  return divRoundHalfUp(onHand * currentCost + inQuantity * inUnitCost, onHand + inQuantity)
}

/** Fatura kaleminin KDV hariç birim maliyeti: (satır toplamı - KDV) / adet, indirim düşülmüş. */
export function lineUnitCost(lineTotal: number, vatAmount: number, quantity: number): number {
  return divRoundHalfUp(lineTotal - vatAmount, quantity)
}
