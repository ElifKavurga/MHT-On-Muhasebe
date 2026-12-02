import { describe, expect, it } from 'vitest'
import { divRoundHalfUp, lineUnitCost, nextAverageCost } from './average-cost'

describe('divRoundHalfUp', () => {
  it.each([
    [10, 4, 3], // 2,5 → 3
    [9, 4, 2], // 2,25 → 2
    [11, 4, 3], // 2,75 → 3
    [7, 2, 4], // 3,5 → 4
    [0, 5, 0],
    [6, 3, 2]
  ])('%i / %i = %i', (a, b, expected) => {
    expect(divRoundHalfUp(a, b)).toBe(expected)
  })
})

describe('nextAverageCost', () => {
  it('ağırlıklı ortalama: 10 adet × 100 + 10 adet × 200 → 150', () => {
    expect(nextAverageCost(10, 100, 10, 200)).toBe(150)
  })

  it('yarım kuruş yukarı yuvarlanır: (1 × 100 + 1 × 101) / 2 = 100,5 → 101', () => {
    expect(nextAverageCost(1, 100, 1, 101)).toBe(101)
    expect(nextAverageCost(3, 100, 1, 101)).toBe(100) // 100,25
    expect(nextAverageCost(1, 100, 3, 101)).toBe(101) // 100,75
  })

  it('eldeki stok sıfır veya eksiyse ortalama giriş maliyetidir', () => {
    expect(nextAverageCost(0, 999, 5, 120)).toBe(120)
    expect(nextAverageCost(-3, 999, 5, 120)).toBe(120)
  })

  it('büyük tutarlarda tam sayı kalır', () => {
    const v = nextAverageCost(1_000_000, 123_457, 3, 987_654)
    expect(Number.isInteger(v)).toBe(true)
  })
})

describe('lineUnitCost', () => {
  it('KDV hariç ve indirimli birim maliyet: (satır - KDV) / adet', () => {
    expect(lineUnitCost(12_000, 2_000, 4)).toBe(2_500)
    expect(lineUnitCost(10_000, 0, 3)).toBe(3_333)
    expect(lineUnitCost(10_001, 0, 3)).toBe(3_334) // 3333,67
  })
})
