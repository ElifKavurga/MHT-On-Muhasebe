import type { CompanyInfo } from '@shared/schemas/company'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { formatTL } from '@shared/utils/currency'
import { formatDate, formatDateTime } from '@shared/utils/date'
import { discountBreakdown, vatBreakdown } from '@shared/utils/invoice-breakdown'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'

/** Fatura çıktısındaki cari bilgisi: ad, adres, vergi dairesi/no, telefon (dolu olanlar). */
export interface InvoiceParty {
  name: string
  address: string | null
  taxOffice: string | null
  taxNumber: string | null
  phone: string | null
}

const DOC_TITLES: Record<InvoiceDetail['type'], string> = {
  SALES: 'Satış faturası',
  PURCHASE: 'Alış faturası'
}
const RETURN_TITLES: Record<InvoiceDetail['type'], string> = {
  SALES: 'Satış iade faturası',
  PURCHASE: 'Alış iade faturası'
}

/** Cari bölümünün başlığı: satışta alıcı, alışta satıcı. */
const PARTY_LABELS: Record<InvoiceDetail['type'], string> = {
  SALES: 'Alıcı',
  PURCHASE: 'Satıcı'
}

/** Durum şeridi ve filigranı: iptal ve taslak belirgin (renk + metin); onaylıda yok. */
const STATUS_MARKS: Partial<
  Record<InvoiceDetail['status'], { css: string; band: string; watermark: string }>
> = {
  CANCELLED: {
    css: 'cancelled',
    band: 'İptal edildi: bu fatura geçersizdir; stok ve cari etkisi geri alınmıştır.',
    watermark: 'İPTAL'
  },
  DRAFT: {
    css: 'draft',
    band: 'Taslak: onaylanmamıştır, geçerli fatura değildir.',
    watermark: 'TASLAK'
  }
}

/** Belge başlığı (pencere adı ve önerilen PDF adı): "Fatura SAT-2026-0001" / "Taslak fatura". */
export function invoiceDocTitle(invoice: Pick<InvoiceDetail, 'invoiceNumber'>): string {
  return invoice.invoiceNumber ? `Fatura ${invoice.invoiceNumber}` : 'Taslak fatura'
}

const text = (value: string | null): string => escapeHtml(value ?? '')

function partyHtml(type: InvoiceDetail['type'], party: InvoiceParty): string {
  const tax = [party.taxOffice, party.taxNumber].filter((v): v is string => !!v).join(' / ')
  const lines = [
    party.address ? `<p class="muted">${text(party.address)}</p>` : '',
    tax ? `<p class="muted">Vergi dairesi / no: ${escapeHtml(tax)}</p>` : '',
    party.phone ? `<p class="muted">Telefon: ${text(party.phone)}</p>` : ''
  ].filter((l) => l !== '')
  return `<div>
    <div class="label">${PARTY_LABELS[type]}</div>
    <p><strong>${text(party.name)}</strong></p>
    ${lines.join('\n    ')}
  </div>`
}

function metaHtml(invoice: InvoiceDetail): string {
  const rows: [string, string][] = [
    ['Fatura no', invoice.invoiceNumber ?? 'Numara onayda verilir'],
    ['Fatura tarihi', formatDate(invoice.issueDate)],
    ...(invoice.isReturn
      ? [['Kaynak fatura', invoice.sourceInvoiceNumber ?? '—'] as [string, string]]
      : [['Vade tarihi', invoice.dueDate ? formatDate(invoice.dueDate) : '—'] as [string, string]])
  ]
  return `<div>
    <div class="label">${(invoice.isReturn ? RETURN_TITLES : DOC_TITLES)[invoice.type]}</div>
    <table class="meta">
      ${rows.map(([k, v]) => `<tr><td>${k}</td><td><strong>${escapeHtml(v)}</strong></td></tr>`).join('\n      ')}
    </table>
  </div>`
}

function itemsHtml(invoice: InvoiceDetail): string {
  const rows = invoice.items
    .map(
      (item, index) => `<tr>
      <td class="num">${String(index + 1)}</td>
      <td>${text(item.productName)}</td>
      <td class="num">${String(item.quantity)}</td>
      <td class="num">${formatTL(item.unitPrice)}</td>
      <td class="num">${item.discountAmount > 0 ? formatTL(item.discountAmount) : '—'}</td>
      <td class="num">%${String(item.vatRate)}</td>
      <td class="num">${formatTL(item.vatAmount)}</td>
      <td class="num">${formatTL(item.lineTotal)}</td>
    </tr>`
    )
    .join('\n    ')
  return `<table aria-label="Kalemler">
  <thead><tr>
    <th class="num">Sıra</th><th>Ürün / hizmet</th><th class="num">Miktar</th>
    <th class="num">Birim fiyat</th><th class="num">İskonto</th><th class="num">KDV oranı</th>
    <th class="num">KDV</th><th class="num">Tutar (KDV dahil)</th>
  </tr></thead>
  <tbody>
    ${rows}
  </tbody>
</table>`
}

function vatHtml(invoice: InvoiceDetail): string {
  const rows = vatBreakdown(invoice.items)
    .map(
      (r) =>
        `<tr><td>%${String(r.rate)}</td><td class="num">${formatTL(r.base)}</td><td class="num">${formatTL(r.vat)}</td></tr>`
    )
    .join('\n    ')
  return `<h2>KDV dökümü</h2>
<table aria-label="KDV dökümü" style="width: 110mm">
  <thead><tr><th>KDV oranı</th><th class="num">Matrah</th><th class="num">KDV</th></tr></thead>
  <tbody>
    ${rows}
  </tbody>
</table>`
}

function totalsHtml(invoice: InvoiceDetail): string {
  const discount = discountBreakdown(invoice)
  const rows: [string, number][] = []
  if (discount.total > 0) {
    rows.push(['İskontosuz tutar', discount.gross])
    if (discount.itemDiscount > 0) rows.push(['Kalem iskontosu', -discount.itemDiscount])
    if (discount.generalDiscount > 0) rows.push(['Genel iskonto', -discount.generalDiscount])
  }
  rows.push(['Ara toplam (KDV hariç)', invoice.subtotal], ['KDV toplamı', invoice.vatTotal])
  return `<table class="totals" aria-label="Toplamlar">
  ${rows.map(([k, v]) => `<tr><th>${k}</th><td class="num">${formatTL(v)}</td></tr>`).join('\n  ')}
  <tr class="grand"><th>Genel toplam</th><td class="num"><strong>${formatTL(invoice.grandTotal)}</strong></td></tr>
</table>`
}

/**
 * A4 fatura (S7-A1.2): firma başlığı ve logo, cari, fatura no/tarih/vade, kalemler, KDV dökümü,
 * iskonto ve toplamlar (TL). İptal ve taslak belirgin şerit ve filigranla işaretlenir. Toplamlar
 * kayıtlı faturadan okunur; döküm ekrandakiyle aynı fonksiyonla hesaplanır.
 */
export function renderInvoice(
  company: CompanyInfo,
  invoice: InvoiceDetail,
  party: InvoiceParty,
  now: Date
): PrintDocument {
  const mark = STATUS_MARKS[invoice.status]
  const bodyHtml = `
${mark ? `<div class="watermark ${mark.css}" aria-hidden="true">${mark.watermark}</div>` : ''}
${renderCompanyHeader(company)}
${mark ? `<div class="status-band ${mark.css}" role="note">${mark.band}</div>` : ''}
<section class="parties">
  ${partyHtml(invoice.type, party)}
  ${metaHtml(invoice)}
</section>
${itemsHtml(invoice)}
${totalsHtml(invoice)}
${vatHtml(invoice)}
${invoice.description ? `<h2>Açıklama</h2>\n<p>${text(invoice.description)}</p>` : ''}
<p class="doc-footer">Yazdırma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: invoiceDocTitle(invoice), bodyHtml }
}
