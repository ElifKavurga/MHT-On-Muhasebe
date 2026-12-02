import { describe, expect, it } from 'vitest'
import {
  LICENSE_REQUEST_EMAIL,
  buildLicenseRequestMailto,
  cleanCompanyTitle,
  isLicenseRequestMailto
} from './license-request'

const ID = 'MHT-ABCDE-FGHJK-LMNPQ-RSTUV'

function parse(url: string): { to: string; subject: string; body: string } {
  const [head = '', query = ''] = url.replace(/^mailto:/, '').split('?')
  const params = new URLSearchParams(query)
  return { to: head, subject: params.get('subject') ?? '', body: params.get('body') ?? '' }
}

describe('buildLicenseRequestMailto', () => {
  it('sabit alıcıya gider; kimlik, unvan ve sürüm gövdededir', () => {
    const url = buildLicenseRequestMailto({
      machineId: ID,
      companyTitle: 'Örnek Ticaret & Ortakları Ltd. Şti.',
      appVersion: '1.0.0'
    })
    const mail = parse(url)
    expect(mail.to).toBe(LICENSE_REQUEST_EMAIL)
    expect(mail.subject).toBe('MHT Ön Muhasebe lisans isteği')
    expect(mail.body).toContain(`Bilgisayar kimliği: ${ID}`)
    expect(mail.body).toContain('Firma unvanı: Örnek Ticaret & Ortakları Ltd. Şti.')
    expect(mail.body).toContain('Uygulama sürümü: 1.0.0')
    expect(isLicenseRequestMailto(url)).toBe(true)
  })

  it('unvan boşsa bunu yazar', () => {
    const mail = parse(
      buildLicenseRequestMailto({ machineId: ID, companyTitle: '  ', appVersion: '1.0.0' })
    )
    expect(mail.body).toContain('Firma unvanı: (yazılmadı)')
  })

  it('unvana gömülü satır sonu ya da adres/başlık enjeksiyonu alıcıyı ve başlığı değiştiremez', () => {
    const url = buildLicenseRequestMailto({
      machineId: ID,
      companyTitle: 'Firma\r\nBcc: baska@example.com?to=x&subject=ele',
      appVersion: '1.0.0'
    })
    const mail = parse(url)
    expect(mail.to).toBe(LICENSE_REQUEST_EMAIL)
    expect(mail.subject).toBe('MHT Ön Muhasebe lisans isteği')
    expect(url.match(/&/g)?.length).toBe(1)
    expect(mail.body).not.toMatch(/\r\nBcc:/)
  })
})

describe('cleanCompanyTitle', () => {
  it('denetim karakterlerini boşluğa çevirir, kırpar ve 120 karakterle sınırlar', () => {
    expect(cleanCompanyTitle('  A\tB\nC  ')).toBe('A B C')
    expect(cleanCompanyTitle('x'.repeat(300))).toHaveLength(120)
  })
})

describe('isLicenseRequestMailto', () => {
  it('yalnızca sabit alıcıya giden mailto kabul edilir', () => {
    expect(isLicenseRequestMailto(`mailto:${LICENSE_REQUEST_EMAIL}?subject=a`)).toBe(true)
    expect(isLicenseRequestMailto('mailto:baska@example.com?subject=a')).toBe(false)
    expect(isLicenseRequestMailto('https://example.com')).toBe(false)
    expect(isLicenseRequestMailto(`mailto:baska@example.com,${LICENSE_REQUEST_EMAIL}?x=1`)).toBe(
      false
    )
  })
})
