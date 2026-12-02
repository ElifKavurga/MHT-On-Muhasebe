import { describe, expect, it, vi } from 'vitest'
import type { ProductRecord } from '@shared/types/product'
import {
  LOOKUP_ERROR,
  MAX_QUANTITY,
  addProduct,
  cartTotals,
  lookupProduct,
  notFoundMessage,
  parseQuantity,
  removeLine,
  setQuantity,
  stockShortage
} from './quick-sale-model'

const product = (over: Partial<ProductRecord> = {}): ProductRecord =>
  ({
    id: 1,
    code: 'STK-0001',
    name: 'Kalem',
    unit: 'ADET',
    salePrice: 10_000,
    vatRate: 20,
    stockQuantity: 5,
    ...over
  }) as ProductRecord

describe('sepet', () => {
  it('aynı ürün tekrar okutulunca adet artar, yeni ürün satır olur', () => {
    let cart = addProduct([], product())
    cart = addProduct(cart, product())
    cart = addProduct(cart, product({ id: 2, name: 'Defter' }))
    expect(cart.map((l) => [l.productId, l.quantity])).toEqual([
      [1, 2],
      [2, 1]
    ])
  })

  it('adet üst sınırı aşılmaz; adet değişir; satır silinir', () => {
    let cart = setQuantity(addProduct([], product()), 1, 20_000)
    expect(cart[0]?.quantity).toBe(MAX_QUANTITY)
    cart = setQuantity(cart, 1, 3)
    expect(cart[0]?.quantity).toBe(3)
    expect(removeLine(cart, 1)).toEqual([])
  })

  it('birim fiyat kart satış fiyatından, KDV hariç; satır güncel stoğu taşır', () => {
    const cart = addProduct(addProduct([], product()), product({ stockQuantity: 2 }))
    expect(cart[0]).toMatchObject({ unitPrice: 10_000, vatRate: 20, stock: 2 })
  })
})

describe('parseQuantity', () => {
  it.each([
    ['3', 3],
    [' 12 ', 12],
    ['9999', 9999]
  ])('%s -> %i', (text, n) => {
    expect(parseQuantity(text)).toBe(n)
  })
  it.each(['', '0', '-1', '1,5', 'abc', '10000', '1e3'])('geçersiz: "%s"', (text) => {
    expect(parseQuantity(text)).toBeNull()
  })
})

describe('cartTotals', () => {
  it('KDV kalem bazında yuvarlanır, genel toplam kalemlerin toplamıdır', () => {
    // 3 × 3,33 = 9,99 + %20 KDV 2,00 (1,998 → 2,00); 1 × 10,00 + %1 KDV 0,10
    const cart = addProduct(
      addProduct([], product({ salePrice: 333, vatRate: 20 }), 3),
      product({ id: 2, salePrice: 1_000, vatRate: 1 })
    )
    const t = cartTotals(cart)
    expect(t.subtotal).toBe(999 + 1_000)
    expect(t.vatTotal).toBe(200 + 10)
    expect(t.grandTotal).toBe(t.lines.reduce((a, b) => a + b, 0))
    expect(t.grandTotal).toBe(t.subtotal + t.vatTotal)
    expect(t.quantity).toBe(4)
  })

  it('boş sepet sıfırdır', () => {
    expect(cartTotals([])).toEqual({
      lines: [],
      subtotal: 0,
      vatTotal: 0,
      grandTotal: 0,
      quantity: 0
    })
  })
})

describe('stockShortage', () => {
  it('stoğu aşan miktar; eksi stokta tüm adet eksik', () => {
    expect(stockShortage({ quantity: 3, stock: 5 })).toBe(0)
    expect(stockShortage({ quantity: 8, stock: 5 })).toBe(3)
    expect(stockShortage({ quantity: 2, stock: -4 })).toBe(2)
  })
})

describe('lookupProduct', () => {
  it('bulundu, bulunamadı, hata ve istisna', async () => {
    expect(
      await lookupProduct(
        { findForSale: () => Promise.resolve({ ok: true, data: product() }) },
        'x'
      )
    ).toMatchObject({ status: 'found' })
    expect(
      await lookupProduct({ findForSale: () => Promise.resolve({ ok: true, data: null }) }, 'x')
    ).toEqual({ status: 'notFound' })
    expect(
      await lookupProduct(
        {
          findForSale: () => Promise.resolve({ ok: false, code: 'BUSINESS_RULE', message: 'Pasif' })
        },
        'x'
      )
    ).toEqual({ status: 'error', message: 'Pasif' })
    const boom = vi.fn().mockRejectedValue(new Error('x'))
    expect(await lookupProduct({ findForSale: boom }, 'x')).toEqual({
      status: 'error',
      message: LOOKUP_ERROR
    })
    expect(notFoundMessage('123')).toContain('"123"')
  })
})
