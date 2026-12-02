import type { InvoiceDetail, InvoiceReturnInput } from '@shared/schemas/invoice'

type Item = InvoiceDetail['items'][number]

/** Kalem için kalan iade hakkı. */
export function returnableOf(item: Pick<Item, 'quantity' | 'returnedQuantity'>): number {
  return Math.max(item.quantity - item.returnedQuantity, 0)
}

/** Faturaya iade kesilebilir mi: onaylı, iade değil, en az bir kalemde iade hakkı var. */
export function canReturn(invoice: InvoiceDetail): boolean {
  return (
    invoice.status === 'ISSUED' &&
    !invoice.isReturn &&
    invoice.items.some((i) => returnableOf(i) > 0)
  )
}

/** Yerel tarih (YYYY-AA-GG). */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Girilen miktarlardan istek; hiç miktar yoksa `null`. */
export function returnInputFrom(
  source: InvoiceDetail,
  quantities: Readonly<Record<number, number>>,
  issueDate: string,
  description: string
): InvoiceReturnInput | null {
  const items = source.items
    .filter((i) => (quantities[i.id] ?? 0) > 0)
    .map((i) => ({ sourceItemId: i.id, quantity: quantities[i.id] ?? 0 }))
  return items.length === 0 ? null : { sourceInvoiceId: source.id, issueDate, description, items }
}
