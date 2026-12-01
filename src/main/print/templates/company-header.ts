import type { CompanyInfo } from '@shared/schemas/company'
import { escapeHtml, safeImageSrc } from '../print-html'

/**
 * Belgelerin ortak firma başlığı: unvan, iletişim ve vergi bilgisi (dolu olanlar), logo varsa sağda.
 * Logo yalnızca gömülü PNG/JPEG olarak yazılır.
 */
export function renderCompanyHeader(company: CompanyInfo): string {
  const logo = safeImageSrc(company.logo)
  const contact = [company.address, company.phone, company.email].filter((v) => v !== '')
  const tax = [company.taxOffice, company.taxNo].filter((v) => v !== '').join(' / ')
  return `
<header class="doc-header">
  <div>
    <h1>${escapeHtml(company.title || 'Firma unvanı girilmemiş')}</h1>
    ${contact.map((line) => `<p class="muted">${escapeHtml(line)}</p>`).join('\n    ')}
    ${tax ? `<p class="muted">Vergi dairesi / no: ${escapeHtml(tax)}</p>` : ''}
  </div>
  ${logo ? `<img src="${logo}" alt="Firma logosu">` : ''}
</header>`
}
