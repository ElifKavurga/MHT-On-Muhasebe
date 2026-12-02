import type { IpcResult } from '@shared/types/ipc'
import type { ProductRecord } from '@shared/types/product'
import type { QuickSaleMethod } from '@shared/schemas/quick-sale'
import { computeInvoice } from '@shared/utils/invoice-calc'

/**
 * Hızlı satış sepetinin modeli (S7-A6.1). Sepet yalnızca ekrandadır; satış kaydı ve ödeme S7-A6.2'dedir.
 * Birim fiyat ürün kartındaki KDV hariç satış fiyatıdır; tutarlar tam sayı kuruş, KDV kalem bazında
 * faturayla aynı hesapla (`computeInvoice`) bulunur.
 */

export const MAX_QUANTITY = 9_999

export interface CartLine {
  productId: number
  code: string | null
  name: string
  unit: string
  /** KDV hariç birim fiyat (kuruş). */
  unitPrice: number
  vatRate: ProductRecord['vatRate']
  quantity: number
  /** Okutulduğu andaki stok (uyarı içindir; satışta ayrıca denetlenir). */
  stock: number
}

export type Cart = readonly CartLine[]

/** Ürünü sepete ekler; sepette varsa adedi artırır. Yeni/artan satır `lastProductId` ile işaretlenir. */
export function addProduct(cart: Cart, product: ProductRecord, quantity = 1): Cart {
  const existing = cart.find((l) => l.productId === product.id)
  if (existing) {
    return cart.map((l) =>
      l.productId === product.id
        ? {
            ...l,
            quantity: Math.min(MAX_QUANTITY, l.quantity + quantity),
            stock: product.stockQuantity
          }
        : l
    )
  }
  return [
    ...cart,
    {
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      unitPrice: product.salePrice,
      vatRate: product.vatRate,
      quantity: Math.min(MAX_QUANTITY, quantity),
      stock: product.stockQuantity
    }
  ]
}

export function setQuantity(cart: Cart, productId: number, quantity: number): Cart {
  return cart.map((l) =>
    l.productId === productId ? { ...l, quantity: Math.min(MAX_QUANTITY, quantity) } : l
  )
}

export function removeLine(cart: Cart, productId: number): Cart {
  return cart.filter((l) => l.productId !== productId)
}

/** Adet metni: 1–9999 arası tam sayı; aksi halde `null`. */
export function parseQuantity(text: string): number | null {
  const t = text.trim()
  if (!/^\d{1,4}$/.test(t)) return null
  const n = Number(t)
  return n >= 1 && n <= MAX_QUANTITY ? n : null
}

export interface CartTotals {
  /** Her satırın KDV dahil tutarı. */
  lines: number[]
  subtotal: number
  vatTotal: number
  grandTotal: number
  /** Toplam adet. */
  quantity: number
}

export function cartTotals(cart: Cart): CartTotals {
  const quantity = cart.reduce((sum, l) => sum + l.quantity, 0)
  const result = computeInvoice(
    cart.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate }))
  )
  if (!result.ok) {
    return { lines: cart.map(() => 0), subtotal: 0, vatTotal: 0, grandTotal: 0, quantity }
  }
  const v = result.value
  return {
    lines: v.items.map((i) => i.lineTotal),
    subtotal: v.subtotal,
    vatTotal: v.vatTotal,
    grandTotal: v.grandTotal,
    quantity
  }
}

/** Satır adedi stoğu aşıyorsa eksik miktar; aşmıyorsa 0. */
export function stockShortage(line: Pick<CartLine, 'quantity' | 'stock'>): number {
  return Math.max(0, line.quantity - Math.max(0, line.stock))
}

export const LOOKUP_ERROR = 'Ürün aranamadı. Tekrar deneyin.'

export function notFoundMessage(code: string): string {
  return `"${code}" barkodlu veya stok kodlu ürün bulunamadı. Barkodu kontrol edin veya ürünü Ürün/stok sayfasından ekleyin.`
}

export type LookupResult =
  | { status: 'found'; product: ProductRecord }
  | { status: 'notFound' }
  | { status: 'error'; message: string }

interface LookupApi {
  findForSale: (request: { code: string }) => Promise<IpcResult<ProductRecord | null>>
}

/** Barkod veya stok kodu ile ürün arar (USB okuyucu klavye gibi yazar, Enter gönderir). */
export async function lookupProduct(api: LookupApi, code: string): Promise<LookupResult> {
  try {
    const result = await api.findForSale({ code })
    if (!result.ok) return { status: 'error', message: result.message }
    return result.data ? { status: 'found', product: result.data } : { status: 'notFound' }
  } catch {
    return { status: 'error', message: LOOKUP_ERROR }
  }
}

// ---- Ödeme (S7-A6.2) ----

export interface PayAccount {
  id: number
  name: string
  type: 'CASH' | 'BANK' | 'POS'
}

/** Yönteme uygun hesaplar: nakit → kasa; kart → banka veya POS; veresiye → hesap yok. */
export function accountsFor(
  method: QuickSaleMethod,
  accounts: readonly PayAccount[]
): PayAccount[] {
  if (method === 'CREDIT') return []
  const types = method === 'CASH' ? ['CASH'] : ['BANK', 'POS']
  return accounts.filter((a) => types.includes(a.type))
}

/** Son seçilen hesap listedeyse o; yoksa listenin ilki; liste boşsa null. */
export function pickAccount(list: readonly PayAccount[], lastId: number | null): number | null {
  if (lastId !== null && list.some((a) => a.id === lastId)) return lastId
  return list[0]?.id ?? null
}

/** TL (ondalıklı giriş) → tam sayı kuruş. */
export function tlToKurus(tl: number): number {
  return Math.round(tl * 100)
}

/** Para üstü: alınan tutardan toplam düşülür; eksikse null (yetersiz). */
export function changeDue(receivedKurus: number, totalKurus: number): number | null {
  return receivedKurus >= totalKurus ? receivedKurus - totalKurus : null
}

export const PAY_ERROR = 'Satış kaydedilemedi. Tekrar deneyin.'

/** Sepeti sunucuya gönderilecek girdiye çevirir; fiyat gönderilmez (sunucu karttan okur). */
export function toSaleRequest(
  cart: Cart,
  method: QuickSaleMethod,
  cashAccountId: number | null,
  accountPartyId: number | null
): {
  items: { productId: number; quantity: number }[]
  method: QuickSaleMethod
  cashAccountId: number | null
  accountPartyId: number | null
} {
  return {
    items: cart.map((l) => ({ productId: l.productId, quantity: l.quantity })),
    method,
    cashAccountId: method === 'CREDIT' ? null : cashAccountId,
    accountPartyId
  }
}
