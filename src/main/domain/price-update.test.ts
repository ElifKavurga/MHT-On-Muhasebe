import { describe, expect, it } from 'vitest'
import { newPrice } from './price-update'

describe('newPrice', () => {
  it.each([
    [10_000, 'percent', 1_000, 'kurus', 11_000], // %10
    [10_000, 'percent', -2_500, 'kurus', 7_500], // %-25
    [333, 'percent', 1_000, 'kurus', 366], // 366,3 → 366
    [335, 'percent', 1_000, 'kurus', 369], // 368,5 → 369 (yarım yukarı)
    [10_000, 'percent', -10_000, 'kurus', 0], // %100 indirim
    [12_345, 'percent', 0, 'lira', 12_300],
    [12_350, 'percent', 0, 'lira', 12_400],
    [10_000, 'amount', 250, 'kurus', 10_250],
    [10_000, 'amount', -250, 'kurus', 9_750],
    [10_000, 'amount', -10_000, 'kurus', 0]
  ] as const)('%i %s %i %s -> %i', (old, mode, value, rounding, expected) => {
    expect(newPrice(old, mode, value, rounding)).toBe(expected)
  })

  it('sıfırın altına düşen sonuç reddedilir', () => {
    expect(newPrice(1_000, 'amount', -1_001, 'kurus')).toBeNull()
    expect(newPrice(1_000, 'percent', -10_001, 'kurus')).toBeNull()
  })
})
