import type { InvoiceListItem } from '@shared/schemas/invoice'

/** İade kesilebilen faturalar: onaylı, kendisi iade olmayan ve tutarı henüz tamamen iade edilmemiş. */
export function returnableInvoices(items: readonly InvoiceListItem[]): InvoiceListItem[] {
  return items.filter(
    (i) => i.status === 'ISSUED' && !i.isReturn && i.returnedAmount < i.grandTotal
  )
}
