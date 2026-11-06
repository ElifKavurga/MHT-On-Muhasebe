export interface RemainingInvoice {
  id: number
  grandTotal: number
}

/**
 * Cari bazında yapılan tahsilat/ödeme toplamını onaylı faturalara en eskiden başlayarak dağıtır
 * (FIFO) ve her faturanın kalan tutarını döner. Tahsilat/ödeme faturaya doğrudan bağlı olmadığı için
 * kalan tutar bu dağıtımdan türetilir; fatura toplamını aşan kısım hiçbir faturaya yazılmaz.
 * `invoices` en eski önce sıralı olmalıdır.
 */
export function allocateFifo(
  invoices: readonly RemainingInvoice[],
  paid: number
): Map<number, number> {
  const result = new Map<number, number>()
  let left = Math.max(paid, 0)
  for (const invoice of invoices) {
    const applied = Math.min(left, invoice.grandTotal)
    result.set(invoice.id, invoice.grandTotal - applied)
    left -= applied
  }
  return result
}
