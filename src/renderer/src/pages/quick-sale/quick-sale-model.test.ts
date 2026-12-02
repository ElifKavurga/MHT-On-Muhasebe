import { describe, expect, it, vi } from 'vitest'
import type { ProductRecord } from '@shared/types/product'
import {
  LOOKUP_ERROR,
  accountsFor,
  changeDue,
  pickAccount,
  tlToKurus,
  toSaleRequest,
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

describe('ödeme', () => {
  const accounts = [
    { id: 1, name: 'Kasa', type: 'CASH' as const },
    { id: 2, name: 'Banka', type: 'BANK' as const },
    { id: 3, name: 'POS', type: 'POS' as const }
  ]
  it('yönteme göre hesap süzülür; son seçim hatırlanır', () => {
    expect(accountsFor('CASH', accounts).map((a) => a.id)).toEqual([1])
    expect(accountsFor('CARD', accounts).map((a) => a.id)).toEqual([2, 3])
    expect(accountsFor('CREDIT', accounts)).toEqual([])
    const card = accountsFor('CARD', accounts)
    expect(pickAccount(card, 3)).toBe(3)
    expect(pickAccount(card, 9)).toBe(2)
    expect(pickAccount([], 3)).toBeNull()
  })
  it('para üstü ve kuruş dönüşümü', () => {
    expect(tlToKurus(10.1)).toBe(1010)
    expect(tlToKurus(0.29)).toBe(29)
    expect(changeDue(15_000, 12_050)).toBe(2_950)
    expect(changeDue(12_050, 12_050)).toBe(0)
    expect(changeDue(1_000, 12_050)).toBeNull()
  })
  it('istek fiyat taşımaz; veresiyede hesap yoktur', () => {
    const cart = addProduct([], product(), 2)
    expect(toSaleRequest(cart, 'CREDIT', 5, 7)).toEqual({
      items: [{ productId: 1, quantity: 2 }],
      method: 'CREDIT',
      cashAccountId: null,
      accountPartyId: 7
    })
  })
})
