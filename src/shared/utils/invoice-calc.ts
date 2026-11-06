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
  /** Kalem iskontosu düşülmüş, KDV hariç tutar: miktar x birim fiyat - kalem iskontosu. */
  net: number
  vatAmount: number
  /** KDV dahil satır tutarı. */
  lineTotal: number
}

/** Kalem tutarı. KDV iskontolu matrah üzerinden hesaplanır ve kalem bazında kuruşa yuvarlanır. */
export function lineAmounts(
  quantity: number,
  unitPrice: number,
  vatRate: number,
  discountAmount = 0
): LineAmounts {
  const net = quantity * unitPrice - discountAmount
  const vatAmount = vatOf(net, vatRate)
  return { net, vatAmount, lineTotal: net + vatAmount }
}

/**
 * Bir tutarı kalemlere `nets` oranında paylaştırır; paylar kuruşa yuvarlanır ve toplamı tam
 * olarak `amount` eder (en büyük kalan yöntemi: artan kuruşlar en büyük kesirli paya, eşitlikte
 * öndeki kaleme gider). Ara çarpımlar güvenli tam sayı sınırını aşabildiği için BigInt kullanılır.
 */
export function allocateDiscount(nets: readonly number[], amount: number): number[] {
  const total = nets.reduce((sum, n) => sum + n, 0)
  if (amount === 0 || total === 0) return nets.map(() => 0)
  const discount = BigInt(amount)
  const base = BigInt(total)
  const shares = nets.map((n) => (discount * BigInt(n)) / base)
  const remainders = nets.map((n) => (discount * BigInt(n)) % base)
  let leftover = amount - shares.reduce((sum, v) => sum + Number(v), 0)
  const order = nets
    .map((_, index) => index)
    .sort((x, y) => {
      const rx = remainders[x] ?? 0n
      const ry = remainders[y] ?? 0n
      return rx === ry ? x - y : rx > ry ? -1 : 1
    })
  const out = shares.map(Number)
  for (const index of order) {
    if (leftover === 0) break
    out[index] = (out[index] ?? 0) + 1
    leftover -= 1
  }
  return out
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

export interface CalcItemInput {
  quantity: number
  unitPrice: number
  vatRate: number
  /** Kalem iskontosu (kuruş); yoksa 0. */
  discountAmount?: number
}

export interface CalcItem {
  /** Miktar x birim fiyat. */
  gross: number
  /** Kalemin kendi iskontosu. */
  discountAmount: number
  /** Genel iskontodan bu kaleme düşen pay. */
  allocatedDiscount: number
  /** Tüm iskontolar düşülmüş KDV matrahı. */
  net: number
  vatAmount: number
  /** KDV dahil satır tutarı. */
  lineTotal: number
}

export interface InvoiceCalc {
  items: CalcItem[]
  /** İskontosuz, KDV hariç toplam. */
  grossTotal: number
  itemDiscountTotal: number
  /** Fatura genel iskontosu (`Invoice.discount_total`). */
  generalDiscount: number
  /** Kalem + genel iskonto. */
  discountTotal: number
  /** Net ara toplam: iskontolar düşülmüş, KDV hariç. */
  subtotal: number
  vatTotal: number
  grandTotal: number
}

export type CalcError =
  | { kind: 'line-too-large'; index: number }
  | { kind: 'item-discount'; index: number }
  | { kind: 'general-discount' }

export type CalcResult = { ok: true; value: InvoiceCalc } | { ok: false; error: CalcError }

/**
 * Fatura hesabı. Kalem iskontosu kalem tutarından düşülür; genel iskonto kalemlere net
 * tutarları oranında paylaştırılır (böylece KDV matrahı da iskontolu olur). KDV her kalemde
 * iskontolu matrah üzerinden kuruşa yuvarlanır; genel toplam kalemlerin toplamıdır.
 * Kalem iskontosu kalem tutarını, genel iskonto kalemlerin net toplamını aşamaz.
 */
export function computeInvoice(items: readonly CalcItemInput[], generalDiscount = 0): CalcResult {
  const prepared: { gross: number; discountAmount: number; afterItem: number }[] = []
  for (const [index, item] of items.entries()) {
    const gross = item.quantity * item.unitPrice
    if (gross > MAX_LINE_NET) return { ok: false, error: { kind: 'line-too-large', index } }
    const discountAmount = item.discountAmount ?? 0
    if (discountAmount > gross) return { ok: false, error: { kind: 'item-discount', index } }
    prepared.push({ gross, discountAmount, afterItem: gross - discountAmount })
  }
  const afterItemTotal = prepared.reduce((sum, p) => sum + p.afterItem, 0)
  if (generalDiscount > afterItemTotal) return { ok: false, error: { kind: 'general-discount' } }

  const shares = allocateDiscount(
    prepared.map((p) => p.afterItem),
    generalDiscount
  )
  const calcItems = prepared.map<CalcItem>((p, index) => {
    const allocatedDiscount = shares[index] ?? 0
    const net = p.afterItem - allocatedDiscount
    const vatAmount = vatOf(net, items[index]?.vatRate ?? 0)
    return {
      gross: p.gross,
      discountAmount: p.discountAmount,
      allocatedDiscount,
      net,
      vatAmount,
      lineTotal: net + vatAmount
    }
  })
  const grossTotal = prepared.reduce((sum, p) => sum + p.gross, 0)
  const itemDiscountTotal = prepared.reduce((sum, p) => sum + p.discountAmount, 0)
  const sums = sumLines(calcItems)
  return {
    ok: true,
    value: {
      items: calcItems,
      grossTotal,
      itemDiscountTotal,
      generalDiscount,
      discountTotal: itemDiscountTotal + generalDiscount,
      ...sums
    }
  }
}
