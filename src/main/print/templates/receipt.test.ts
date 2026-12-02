import { describe, expect, it } from 'vitest'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { renderPrintHtml } from '../print-html'
import { receiptDocTitle, renderReceipt } from './receipt'

const invoice = {
  invoiceNumber: 'SAT-2026-0001',
  issueDate: '2026-12-02',
  vatTotal: 4_000,
  grandTotal: 24_000,
  items: [
    {
      productName: 'Kalem <b>',
      quantity: 2,
      unitPrice: 10_000,
      vatRate: 20,
      lineTotal: 24_000
    }
  ]
} as unknown as InvoiceDetail

describe('fiş şablonu', () => {
  it('kalem, KDV ve toplamı yazar; veriyi kaçışlar; 80 mm sayfa kullanır', () => {
    const doc = renderReceipt({ ...EMPTY_COMPANY_INFO, title: 'Kavurga & Ortakları' }, invoice)
    const html = renderPrintHtml(doc)
    expect(doc.title).toBe('Fiş SAT-2026-0001')
    expect(html).toContain('size: 80mm')
    expect(html).toContain('Kalem &lt;b&gt;')
    expect(html).toContain('Kavurga &amp; Ortakları')
    expect(html).toContain('2 × ')
    expect(html).toContain('Toplam')
    expect(html).toContain('Mali değeri yoktur')
    expect(html).not.toContain('<b>')
  })
  it('A4 belgeler fiş stilini almaz', () => {
    expect(renderPrintHtml({ title: 'x', bodyHtml: '' })).not.toContain('80mm')
    expect(receiptDocTitle({ invoiceNumber: null })).toBe('Fiş')
  })
})
