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

export interface ReturnableInvoice {
  id: number
  partyId: number
  type: string
  grandTotal: number
}

/**
 * İade faturalarını (kaynak fatura başına toplam) kalan tutara yansıtır: iade önce kaynak faturanın
 * açık tutarından düşer (doğrudan ödeme gibi); açık tutarı aşan kısım cari/tür bazında bağlı olmayan
 * tahsilat/ödeme gibi sonraki faturalara en eskiden dağıtılır, artan kalan avans olur.
 * Dönen `direct` ve `extra` girdileri değiştirmez; `extra` anahtarı `cariId:tür`.
 */
export function applyReturnCredits(
  invoices: readonly ReturnableInvoice[],
  direct: ReadonlyMap<number, number>,
  returns: ReadonlyMap<number, number>
): { direct: Map<number, number>; extra: Map<string, number> } {
  const nextDirect = new Map(direct)
  const extra = new Map<string, number>()
  for (const inv of invoices) {
    const returned = returns.get(inv.id) ?? 0
    if (returned <= 0) continue
    const paid = nextDirect.get(inv.id) ?? 0
    const applied = Math.min(returned, Math.max(inv.grandTotal - paid, 0))
    nextDirect.set(inv.id, paid + applied)
    const excess = returned - applied
    if (excess > 0) {
      const key = `${String(inv.partyId)}:${inv.type}`
      extra.set(key, (extra.get(key) ?? 0) + excess)
    }
  }
  return { direct: nextDirect, extra }
}
