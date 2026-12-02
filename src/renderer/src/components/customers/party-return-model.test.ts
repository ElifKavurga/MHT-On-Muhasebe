import { describe, expect, it } from 'vitest'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import { returnableInvoices } from './party-return-model'

function inv(patch: Partial<InvoiceListItem>): InvoiceListItem {
  return {
    id: 1,
    invoiceNumber: 'SAT-2026-0001',
    type: 'SALES',
    accountPartyId: 1,
    accountPartyName: 'A',
    issueDate: '2026-12-01',
    dueDate: null,
    subtotal: 100,
    vatTotal: 20,
    discountTotal: 0,
    grandTotal: 120,
    remainingAmount: 120,
    status: 'ISSUED',
    description: null,
    isReturn: false,
    sourceInvoiceId: null,
    sourceInvoiceNumber: null,
    returnedAmount: 0,
    isActive: true,
    createdAt: '2026-12-01T10:00:00',
    updatedAt: '2026-12-01T10:00:00',
    ...patch
  }
}

describe('returnableInvoices', () => {
  it('onaylı, iade olmayan ve tamamı iade edilmemiş faturaları alır', () => {
    const items = [
      inv({ id: 1 }),
      inv({ id: 2, status: 'DRAFT' }),
      inv({ id: 3, status: 'CANCELLED' }),
      inv({ id: 4, isReturn: true }),
      inv({ id: 5, returnedAmount: 120 }),
      inv({ id: 6, returnedAmount: 50 })
    ]
    expect(returnableInvoices(items).map((i) => i.id)).toEqual([1, 6])
  })
})
