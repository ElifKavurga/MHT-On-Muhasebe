import { describe, expect, it } from 'vitest'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { canReturn, returnableOf, returnInputFrom, todayIso } from './invoice-return-model'

/** S9-A4.1: iade penceresinin kuralları. */

const invoice = (over: Partial<InvoiceDetail> = {}, items = [[1, 5, 2]]): InvoiceDetail =>
  ({
    id: 7,
    status: 'ISSUED',
    isReturn: false,
    items: items.map(([id, quantity, returnedQuantity]) => ({ id, quantity, returnedQuantity })),
    ...over
  }) as InvoiceDetail

describe('iade modeli', () => {
  it('kalan iade hakkı eksiye düşmez', () => {
    expect(returnableOf({ quantity: 5, returnedQuantity: 2 })).toBe(3)
    expect(returnableOf({ quantity: 5, returnedQuantity: 6 })).toBe(0)
  })

  it('yalnızca onaylı, iade olmayan ve hakkı kalan faturaya iade kesilir', () => {
    expect(canReturn(invoice())).toBe(true)
    expect(canReturn(invoice({ status: 'DRAFT' }))).toBe(false)
    expect(canReturn(invoice({ status: 'CANCELLED' }))).toBe(false)
    expect(canReturn(invoice({ isReturn: true }))).toBe(false)
    expect(canReturn(invoice({}, [[1, 5, 5]]))).toBe(false)
  })

  it('istekte yalnızca miktar girilen kalemler olur; hiçbiri yoksa istek yok', () => {
    const source = invoice({}, [
      [1, 5, 0],
      [2, 5, 0]
    ])
    expect(returnInputFrom(source, { 2: 3, 1: 0 }, '2026-03-02', 'not')).toEqual({
      sourceInvoiceId: 7,
      issueDate: '2026-03-02',
      description: 'not',
      items: [{ sourceItemId: 2, quantity: 3 }]
    })
    expect(returnInputFrom(source, {}, '2026-03-02', '')).toBeNull()
  })

  it('bugünün tarihi yerel saatle yazılır', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })
})
