import { describe, expect, it } from 'vitest'
import { lineAmounts, sumLines, vatOf } from './invoice-calc'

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
