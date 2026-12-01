import type { CompanyInfo } from '@shared/schemas/company'
import { formatTL } from '@shared/utils/currency'
import { formatDateTime } from '@shared/utils/date'
import { escapeHtml, type PrintDocument } from '../print-html'
import { renderCompanyHeader } from './company-header'

export const TEST_PAGE_TITLE = 'Deneme sayfası'

/** Örnek tablo satırları (kuruş): okunaklılık ve sağa hizalı tutar sütunu denenir. */
const SAMPLE_ROWS: readonly { name: string; quantity: number; unitPrice: number }[] = [
  { name: 'Örnek ürün A', quantity: 2, unitPrice: 12550 },
  {
    name: 'Örnek ürün B (uzun adlı satırın alt satıra kayması denenir)',
    quantity: 1,
    unitPrice: 9990
  },
  { name: 'Örnek hizmet', quantity: 3, unitPrice: 150000 }
]

/**
 * Deneme sayfası: firma başlığı (logo varsa), örnek tablo ve Türkçe karakter satırı. Yazıcı ve PDF
 * çıktısının A4'e sığdığını ve okunaklı olduğunu denemek içindir; kayıtlı veri değiştirmez.
 */
export function renderTestPage(company: CompanyInfo, now: Date): PrintDocument {
  const rows = SAMPLE_ROWS.map((row) => {
    const total = row.quantity * row.unitPrice
    return `<tr><td>${escapeHtml(row.name)}</td><td class="num">${String(row.quantity)}</td><td class="num">${formatTL(row.unitPrice)}</td><td class="num">${formatTL(total)}</td></tr>`
  }).join('\n')
  const grandTotal = SAMPLE_ROWS.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0)

  const bodyHtml = `
${renderCompanyHeader(company)}
<h2>${TEST_PAGE_TITLE}</h2>
<p>Bu sayfa yazıcı ve PDF ayarlarını denemek içindir; kayıtlı veriyi değiştirmez.</p>
<p>Türkçe karakterler: ç Ç ğ Ğ ı İ ö Ö ş Ş ü Ü</p>
<table>
  <thead><tr><th>Açıklama</th><th class="num">Miktar</th><th class="num">Birim fiyat</th><th class="num">Tutar</th></tr></thead>
  <tbody>
${rows}
  </tbody>
  <tfoot><tr><th colspan="3">Toplam</th><th class="num">${formatTL(grandTotal)}</th></tr></tfoot>
</table>
<p class="doc-footer">Oluşturma: ${escapeHtml(formatDateTime(now.toISOString()))}</p>
`
  return { title: TEST_PAGE_TITLE, bodyHtml }
}
