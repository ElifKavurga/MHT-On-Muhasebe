import type { CompanyInfo } from '@shared/schemas/company'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { escapeHtml, type PrintDocument } from '../print-html'

/** Belge başlığı (pencere adı ve önerilen PDF adı): "Fiş SAT-2026-0001". */
export function receiptDocTitle(invoice: Pick<InvoiceDetail, 'invoiceNumber'>): string {
  return invoice.invoiceNumber ? `Fiş ${invoice.invoiceNumber}` : 'Fiş'
}

/**
 * 80 mm dar fiş (S7-A6.2): firma unvanı, fatura no/tarih, kalemler (adet × birim fiyat = tutar),
 * KDV ve genel toplam. Resmî mali fiş değildir; altında bu not yer alır. Ödeme yöntemi faturada
 * tutulmadığı için fişte yazmaz.
 */
export function renderReceipt(company: CompanyInfo, invoice: InvoiceDetail): PrintDocument {
  const rows = invoice.items
    .map(
      (item) => `<tr class="r-item"><td colspan="2">${escapeHtml(item.productName)}</td></tr>
  <tr><td class="muted">${String(item.quantity)} × ${formatTL(item.unitPrice)} (KDV %${String(item.vatRate)})</td><td class="num">${formatTL(item.lineTotal)}</td></tr>`
    )
    .join('\n  ')
  return {
    title: receiptDocTitle(invoice),
    paper: 'receipt',
    bodyHtml: `<div class="receipt">
  <p class="r-title">${escapeHtml(company.title || 'Firma unvanı girilmemiş')}</p>
  ${company.phone ? `<p class="muted r-center">${escapeHtml(company.phone)}</p>` : ''}
  <p class="r-center muted">${escapeHtml(invoice.invoiceNumber ?? '')} · ${formatDate(invoice.issueDate)}</p>
  <table aria-label="Kalemler">
  ${rows}
  </table>
  <table aria-label="Toplamlar" class="r-totals">
    <tr><td>KDV toplamı</td><td class="num">${formatTL(invoice.vatTotal)}</td></tr>
    <tr class="r-grand"><td>Toplam</td><td class="num">${formatTL(invoice.grandTotal)}</td></tr>
  </table>
  <p class="r-center muted">Mali değeri yoktur.</p>
</div>`
  }
}
