import { describe, expect, it } from 'vitest'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'
import { defaultPdfName, escapeHtml, PRINT_CSP, renderPrintHtml, safeImageSrc } from './print-html'
import { renderTestPage, TEST_PAGE_TITLE } from './templates/test-page'

const LOGO = 'data:image/png;base64,iVBORw0KGgo='

describe('escapeHtml', () => {
  it('HTML özel karakterlerini kaçışlar', () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'a'`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;a&#39;'
    )
  })

  it('Türkçe karakterlere dokunmaz', () => {
    expect(escapeHtml('Çağrı Şükrü İğdır')).toBe('Çağrı Şükrü İğdır')
  })
})

describe('safeImageSrc', () => {
  it('yalnızca PNG/JPEG data adresini kabul eder', () => {
    expect(safeImageSrc(LOGO)).toBe(LOGO)
    expect(safeImageSrc('https://ornek.com/logo.png')).toBe('')
    expect(safeImageSrc('file:///C:/logo.png')).toBe('')
    expect(safeImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBe('')
    expect(safeImageSrc('data:image/png;base64,abc" onerror="x')).toBe('')
  })
})

describe('renderPrintHtml', () => {
  const html = renderPrintHtml({ title: 'A & B <Rapor>', bodyHtml: '<p>gövde</p>' })

  it('A4 sayfa düzeni, Türkçe dil ve UTF-8 içerir', () => {
    expect(html).toContain('@page { size: A4;')
    expect(html).toContain('<html lang="tr">')
    expect(html).toContain('<meta charset="utf-8">')
    expect(html).toContain('<p>gövde</p>')
  })

  it('betik ve uzak içerik kapalı bir CSP taşır', () => {
    expect(html).toContain(`content="${PRINT_CSP}"`)
    expect(PRINT_CSP).toContain("default-src 'none'")
    expect(PRINT_CSP).not.toMatch(/script-src|https?:/)
  })

  it('başlığı kaçışlar', () => {
    expect(html).toContain('<title>A &amp; B &lt;Rapor&gt;</title>')
  })
})

describe('defaultPdfName', () => {
  it('başlık ve günden ad üretir, geçersiz karakterleri atar', () => {
    const now = new Date(2026, 11, 1, 10, 0)
    expect(defaultPdfName('Deneme sayfası', now)).toBe('Deneme sayfası-2026-12-01.pdf')
    expect(defaultPdfName('Fatura: A/1?', now)).toBe('Fatura A 1-2026-12-01.pdf')
    expect(defaultPdfName('  ', now)).toBe('Belge-2026-12-01.pdf')
  })
})

describe('deneme sayfası şablonu', () => {
  const now = new Date('2026-12-01T09:30:00Z')

  it('firma bilgisini kaçışlayarak yazar; betik ve uzak adres içermez', () => {
    const doc = renderTestPage(
      {
        ...EMPTY_COMPANY_INFO,
        title: 'Kavurga <b>Ticaret</b>',
        address: 'Atatürk Cad. "No: 5"',
        taxOffice: 'Kadıköy',
        taxNo: '1234567890',
        logo: LOGO
      },
      now
    )
    const html = renderPrintHtml(doc)
    expect(doc.title).toBe(TEST_PAGE_TITLE)
    expect(html).toContain('Kavurga &lt;b&gt;Ticaret&lt;/b&gt;')
    expect(html).toContain('Atatürk Cad. &quot;No: 5&quot;')
    expect(html).toContain('Vergi dairesi / no: Kadıköy / 1234567890')
    expect(html).toContain(`<img src="${LOGO}"`)
    expect(html).not.toMatch(/<script/i)
    expect(html).not.toMatch(/(src|href)="https?:/i)
  })

  it('tutarları TL biçiminde, toplamı kalemlerin toplamı olarak yazar', () => {
    const html = renderPrintHtml(renderTestPage(EMPTY_COMPANY_INFO, now))
    expect(html).toContain('251,00 ₺')
    expect(html).toContain('4.500,00 ₺')
    // 2 x 125,50 + 1 x 99,90 + 3 x 1.500,00
    expect(html).toContain('4.850,90 ₺')
    expect(html).toContain('01.12.2026 12:30')
  })

  it('logo ve unvan yoksa görsel eklemez, yer tutucu unvan yazar', () => {
    const html = renderPrintHtml(renderTestPage(EMPTY_COMPANY_INFO, now))
    expect(html).not.toContain('<img')
    expect(html).toContain('Firma unvanı girilmemiş')
  })
})
