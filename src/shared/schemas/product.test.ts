import { describe, expect, it } from 'vitest'
import { EMPTY_PRODUCT_FORM, productInputSchema } from './product'

const valid = { ...EMPTY_PRODUCT_FORM, name: 'Kalem' }
const parse = (patch: Record<string, unknown>) =>
  productInputSchema.safeParse({ ...valid, ...patch })
const messageOf = (patch: Record<string, unknown>, field: string): string | undefined => {
  const result = parse(patch)
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message
}

describe('productInputSchema', () => {
  it('yalnızca ad dolu olsa da geçer; varsayılanlar uygulanır', () => {
    const result = productInputSchema.safeParse({ name: 'Kalem' })
    expect(result.success && result.data).toMatchObject({
      code: '',
      barcode: '',
      unit: 'ADET',
      vatRate: 20,
      purchasePrice: 0,
      salePrice: 0,
      criticalStockLevel: 0
    })
  })

  it('tüm alanlar geçerliyse geçer ve metinleri kırpar', () => {
    const result = parse({
      code: 'STK-0001',
      name: '  Kalem ',
      barcode: '8690000000017',
      unit: ' KG ',
      vatRate: 10,
      purchasePrice: 1250,
      salePrice: 2000,
      criticalStockLevel: 5
    })
    expect(result.success && result.data).toMatchObject({ name: 'Kalem', unit: 'KG', vatRate: 10 })
  })

  it('ad en az 2 karakter olmalı', () => {
    expect(messageOf({ name: 'K' }, 'name')).toBe('Ürün adı en az 2 karakter olmalı')
  })

  it('yalnızca tanımlı KDV oranlarını kabul eder', () => {
    for (const vatRate of [0, 1, 10, 20]) expect(parse({ vatRate }).success).toBe(true)
    expect(messageOf({ vatRate: 18 }, 'vatRate')).toBe(
      'KDV oranı 0, 1, 10, 20 değerlerinden biri olmalı'
    )
    expect(messageOf({ vatRate: 10.5 }, 'vatRate')).toBeDefined()
  })

  it('fiyatlar tam sayı kuruş olmalı, kesirli veya negatif olamaz', () => {
    expect(messageOf({ purchasePrice: 10.5 }, 'purchasePrice')).toBe(
      'Alış fiyatı tam sayı kuruş olmalı'
    )
    expect(messageOf({ salePrice: -1 }, 'salePrice')).toBe('Satış fiyatı negatif olamaz')
    expect(parse({ salePrice: 0 }).success).toBe(true)
  })

  it('barkod isteğe bağlıdır; doluysa biçimi denetlenir', () => {
    expect(parse({ barcode: '' }).success).toBe(true)
    expect(messageOf({ barcode: 'ab' }, 'barcode')).toContain('en az 4 karakter')
    expect(messageOf({ barcode: 'abc def' }, 'barcode')).toBeDefined()
  })

  it('stok kodu biçimini denetler', () => {
    expect(parse({ code: 'STK-0001' }).success).toBe(true)
    expect(messageOf({ code: 'stk 1' }, 'code')).toContain('harf, rakam ve tire')
  })

  it('birim boş olamaz', () => {
    expect(messageOf({ unit: '  ' }, 'unit')).toBe('Birim boş olamaz')
  })

  it('kritik stok seviyesi 0 veya pozitif tam sayı olmalı', () => {
    expect(messageOf({ criticalStockLevel: -1 }, 'criticalStockLevel')).toBe(
      'Kritik stok seviyesi negatif olamaz'
    )
    expect(messageOf({ criticalStockLevel: 1.5 }, 'criticalStockLevel')).toBe(
      'Kritik stok seviyesi tam sayı olmalı'
    )
  })

  it('stok miktarını girdide kabul etmez', () => {
    expect(parse({ stockQuantity: 10 }).success).toBe(false)
  })
})
