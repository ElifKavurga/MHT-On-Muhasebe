/**
 * Fatura tutar hesabı. Hepsi tam sayı kuruşla çalışır, kayan nokta kullanılmaz. Sunucu (kayıt)
 * ve form (canlı gösterim) aynı fonksiyonları kullanır; bağlayıcı olan sunucu hesabıdır.
 */

/** Bir kalemin KDV hariç üst sınırı (kuruş): çarpımların güvenli tam sayı aralığında kalması için. */
export const MAX_LINE_NET = 10_000_000_000_000

/** Tam sayı kuruşta `net * oran / 100`, yarım yukarı yuvarlanır. */
export function vatOf(net: number, rate: number): number {
  const product = net * rate
  const rest = product % 100
  return (product - rest) / 100 + (rest >= 50 ? 1 : 0)
}

export interface LineAmounts {
  /** KDV hariç tutar: miktar x birim fiyat. */
  net: number
  vatAmount: number
  /** KDV dahil satır tutarı. */
  lineTotal: number
}

/** Kalem tutarı. KDV kalem bazında kuruşa yuvarlanır. */
export function lineAmounts(quantity: number, unitPrice: number, vatRate: number): LineAmounts {
  const net = quantity * unitPrice
  const vatAmount = vatOf(net, vatRate)
  return { net, vatAmount, lineTotal: net + vatAmount }
}

export interface InvoiceSums {
  subtotal: number
  vatTotal: number
  grandTotal: number
}

/** Genel toplam kalemlerin toplamıdır; ara toplam = genel toplam - KDV. */
export function sumLines(
  lines: readonly Pick<LineAmounts, 'vatAmount' | 'lineTotal'>[]
): InvoiceSums {
  const vatTotal = lines.reduce((sum, l) => sum + l.vatAmount, 0)
  const grandTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
  return { subtotal: grandTotal - vatTotal, vatTotal, grandTotal }
}
