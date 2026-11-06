import { describe, expect, it } from 'vitest'
import { allocateFifo } from './invoice-remaining'

const invoices = [
  { id: 1, grandTotal: 1_000 },
  { id: 2, grandTotal: 2_000 },
  { id: 3, grandTotal: 500 }
]

describe('allocateFifo', () => {
  it('ödeme yoksa kalan fatura toplamıdır', () => {
    expect([...allocateFifo(invoices, 0)]).toEqual([
      [1, 1_000],
      [2, 2_000],
      [3, 500]
    ])
  })
  it('ödeme en eski faturadan başlayarak dağıtılır; kısmi ödeme kalan bırakır', () => {
    expect([...allocateFifo(invoices, 1_500)]).toEqual([
      [1, 0],
      [2, 1_500],
      [3, 500]
    ])
  })
  it('toplamı aşan ödeme tüm faturaları kapatır, negatif kalan oluşmaz', () => {
    expect([...allocateFifo(invoices, 99_999)].map(([, v]) => v)).toEqual([0, 0, 0])
  })
  it('negatif veya fatura yok durumları güvenlidir', () => {
    expect([...allocateFifo(invoices, -5)].map(([, v]) => v)).toEqual([1_000, 2_000, 500])
    expect(allocateFifo([], 100).size).toBe(0)
  })
})
