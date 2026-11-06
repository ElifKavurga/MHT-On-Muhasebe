import { describe, expect, it } from 'vitest'
import { allocateDiscount, computeInvoice, lineAmounts, sumLines, vatOf } from './invoice-calc'

describe('invoice-calc', () => {
  it('vatOf yarım kuruşu yukarı yuvarlar', () => {
    expect(vatOf(25, 20)).toBe(5)
    expect(vatOf(2, 20)).toBe(0)
    expect(vatOf(3, 20)).toBe(1)
    expect(vatOf(5, 10)).toBe(1)
    expect(vatOf(0, 20)).toBe(0)
    expect(vatOf(12_345, 0)).toBe(0)
  })

  it('lineAmounts miktar x fiyat + KDV', () => {
    expect(lineAmounts(2, 10_000, 20)).toEqual({ net: 20_000, vatAmount: 4_000, lineTotal: 24_000 })
    expect(lineAmounts(3, 333, 1)).toEqual({ net: 999, vatAmount: 10, lineTotal: 1_009 })
  })

  it('sumLines genel toplamı kalemlerden türetir', () => {
    expect(
      sumLines([
        { vatAmount: 10, lineTotal: 1_009 },
        { vatAmount: 100, lineTotal: 1_099 }
      ])
    ).toEqual({ subtotal: 1_998, vatTotal: 110, grandTotal: 2_108 })
    expect(sumLines([])).toEqual({ subtotal: 0, vatTotal: 0, grandTotal: 0 })
  })
})

const ok = (items: Parameters<typeof computeInvoice>[0], general = 0) => {
  const r = computeInvoice(items, general)
  if (!r.ok) throw new Error(`Hata beklenmiyordu: ${r.error.kind}`)
  return r.value
}

describe('lineAmounts iskonto', () => {
  it('KDV iskontolu matrah üzerinden hesaplanır', () => {
    expect(lineAmounts(2, 10_000, 20, 5_000)).toEqual({
      net: 15_000,
      vatAmount: 3_000,
      lineTotal: 18_000
    })
  })
})

describe('allocateDiscount', () => {
  it('toplamı tam olarak dağıtılan tutara eşittir', () => {
    expect(allocateDiscount([100, 200], 100)).toEqual([33, 67])
    expect(allocateDiscount([1, 1, 1], 2)).toEqual([1, 1, 0])
    expect(allocateDiscount([10_000, 5_000], 3_000)).toEqual([2_000, 1_000])
  })

  it('sıfır iskonto, sıfır matrah ve boş liste', () => {
    expect(allocateDiscount([100, 200], 0)).toEqual([0, 0])
    expect(allocateDiscount([0, 0], 0)).toEqual([0, 0])
    expect(allocateDiscount([], 0)).toEqual([])
  })

  it('sıfır matrahlı kaleme pay düşmez', () => {
    expect(allocateDiscount([0, 300, 0], 100)).toEqual([0, 100, 0])
  })

  it('çok yüksek tutarlarda taşma olmadan tam dağıtır', () => {
    const big = 10_000_000_000_000
    const shares = allocateDiscount([big, big], big + 1)
    expect(shares).toEqual([5_000_000_000_001, 5_000_000_000_000])
    expect((shares[0] ?? 0) + (shares[1] ?? 0)).toBe(big + 1)
  })

  it('tam iskonto kalemleri sıfırlar', () => {
    expect(allocateDiscount([7, 11, 13], 31)).toEqual([7, 11, 13])
  })
})

describe('computeInvoice', () => {
  const item = { quantity: 2, unitPrice: 10_000, vatRate: 20 }

  it('sıfır iskontoda eski hesapla aynıdır', () => {
    const c = ok([item])
    expect(c.items[0]).toEqual({
      gross: 20_000,
      discountAmount: 0,
      allocatedDiscount: 0,
      net: 20_000,
      vatAmount: 4_000,
      lineTotal: 24_000
    })
    expect(c).toMatchObject({
      grossTotal: 20_000,
      discountTotal: 0,
      subtotal: 20_000,
      vatTotal: 4_000,
      grandTotal: 24_000
    })
  })

  it('kalem iskontosu matrahı ve KDV yi düşürür', () => {
    const c = ok([{ ...item, discountAmount: 5_000 }])
    expect(c).toMatchObject({
      grossTotal: 20_000,
      itemDiscountTotal: 5_000,
      discountTotal: 5_000,
      subtotal: 15_000,
      vatTotal: 3_000,
      grandTotal: 18_000
    })
  })

  it('tam iskontoda kalem sıfırlanır', () => {
    const c = ok([{ ...item, discountAmount: 20_000 }])
    expect(c).toMatchObject({ subtotal: 0, vatTotal: 0, grandTotal: 0, discountTotal: 20_000 })
  })

  it('genel iskonto kalemlere paylaştırılır, KDV matrahı da düşer', () => {
    const c = ok(
      [
        { quantity: 1, unitPrice: 10_000, vatRate: 20 },
        { quantity: 1, unitPrice: 5_000, vatRate: 10 }
      ],
      3_000
    )
    expect(c.items.map((i) => i.allocatedDiscount)).toEqual([2_000, 1_000])
    expect(c.items.map((i) => i.vatAmount)).toEqual([1_600, 400])
    expect(c).toMatchObject({
      generalDiscount: 3_000,
      discountTotal: 3_000,
      subtotal: 12_000,
      vatTotal: 2_000,
      grandTotal: 14_000
    })
  })

  it('kalem ve genel iskonto birlikte: toplam iskonto ikisinin toplamıdır', () => {
    const c = ok([{ ...item, discountAmount: 5_000 }], 1_500)
    expect(c).toMatchObject({
      itemDiscountTotal: 5_000,
      generalDiscount: 1_500,
      discountTotal: 6_500,
      subtotal: 13_500,
      vatTotal: 2_700,
      grandTotal: 16_200
    })
    expect(c.grossTotal - c.discountTotal).toBe(c.subtotal)
  })

  it('genel toplam her zaman ara toplam + KDV ve kalem toplamlarının toplamıdır', () => {
    const c = ok(
      [
        { quantity: 3, unitPrice: 333, vatRate: 1, discountAmount: 1 },
        { quantity: 7, unitPrice: 1_001, vatRate: 10 },
        { quantity: 1, unitPrice: 99, vatRate: 20 }
      ],
      101
    )
    expect(c.grandTotal).toBe(c.subtotal + c.vatTotal)
    expect(c.grandTotal).toBe(c.items.reduce((sum, i) => sum + i.lineTotal, 0))
    expect(c.items.reduce((sum, i) => sum + i.allocatedDiscount, 0)).toBe(101)
  })

  it('KDV iskontolu matrahta kuruşa yuvarlanır', () => {
    // 999 - 1 = 998; %1 = 9,98 -> 10
    const c = ok([{ quantity: 3, unitPrice: 333, vatRate: 1, discountAmount: 1 }])
    expect(c.items[0]).toMatchObject({ net: 998, vatAmount: 10, lineTotal: 1_008 })
  })

  it('kalem iskontosu kalem tutarını aşarsa hata verir', () => {
    expect(computeInvoice([item, { ...item, discountAmount: 20_001 }])).toEqual({
      ok: false,
      error: { kind: 'item-discount', index: 1 }
    })
  })

  it('genel iskonto kalemlerin iskontolu toplamını aşarsa hata verir, eşitse sıfırlar', () => {
    expect(computeInvoice([{ ...item, discountAmount: 5_000 }], 15_001)).toEqual({
      ok: false,
      error: { kind: 'general-discount' }
    })
    expect(ok([{ ...item, discountAmount: 5_000 }], 15_000).grandTotal).toBe(0)
  })

  it('aşırı büyük kalem tutarını reddeder; üst sınır kabul edilir', () => {
    expect(
      computeInvoice([{ quantity: 1_000_000, unitPrice: Number.MAX_SAFE_INTEGER, vatRate: 20 }])
    ).toEqual({ ok: false, error: { kind: 'line-too-large', index: 0 } })
    const c = ok([{ quantity: 1, unitPrice: 10_000_000_000_000, vatRate: 20 }], 1)
    expect(c.grandTotal).toBe(c.subtotal + c.vatTotal)
  })

  it('kalem yokken sıfır döner', () => {
    expect(ok([])).toMatchObject({ grandTotal: 0, discountTotal: 0, items: [] })
  })
})
