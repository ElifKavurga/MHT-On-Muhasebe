import { describe, expect, it } from 'vitest'
import { MAX_LOGO_DATA_URL_LENGTH, companyInfoSchema } from './company'

const valid = {
  title: 'MHT Ticaret',
  taxNo: '',
  taxOffice: '',
  address: '',
  phone: '',
  email: '',
  logo: ''
}

const parse = (patch: Record<string, unknown>) =>
  companyInfoSchema.safeParse({ ...valid, ...patch })
const messageOf = (patch: Record<string, unknown>, field: string): string | undefined => {
  const result = parse(patch)
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message
}

const PNG = 'data:image/png;base64,iVBORw0KGgo='

describe('companyInfoSchema', () => {
  it('yalnızca unvan dolu olsa da geçer', () => {
    expect(parse({}).success).toBe(true)
  })

  it('tüm alanlar geçerliyse geçer ve değerleri kırpar', () => {
    const result = parse({
      title: '  MHT Ticaret  ',
      taxNo: '1234567890',
      taxOffice: ' Kadıköy ',
      address: 'Moda Cad. 1',
      phone: '0532 123 45 67',
      email: 'info@mht.com',
      logo: PNG
    })
    expect(result.success && result.data.title).toBe('MHT Ticaret')
    expect(result.success && result.data.taxOffice).toBe('Kadıköy')
  })

  describe('unvan', () => {
    it('boş ve tek karakterli unvanı reddeder', () => {
      expect(messageOf({ title: '' }, 'title')).toBe('Unvan en az 2 karakter olmalı')
      expect(messageOf({ title: ' a ' }, 'title')).toBe('Unvan en az 2 karakter olmalı')
    })
    it('iki karakteri kabul eder, 121 karakteri reddeder', () => {
      expect(parse({ title: 'AB' }).success).toBe(true)
      expect(messageOf({ title: 'a'.repeat(121) }, 'title')).toContain('en fazla 120')
    })
  })

  describe('vergi numarası', () => {
    it.each(['1234567890', '12345678901', ''])('%j geçerli', (taxNo) => {
      expect(parse({ taxNo }).success).toBe(true)
    })
    it.each(['123456789', '123456789012', 'abcdefghij', '1234 567890', '12345678 90'])(
      '%j geçersiz',
      (taxNo) => {
        expect(messageOf({ taxNo }, 'taxNo')).toContain('10 haneli')
      }
    )
  })

  describe('telefon', () => {
    it.each(['0532 123 45 67', '05321234567', '+90 532 123 45 67', '(0212) 123-45-67', ''])(
      '%j geçerli',
      (phone) => {
        expect(parse({ phone }).success).toBe(true)
      }
    )
    it.each(['123', 'telefon', '0532 123 45 6x', '+++905321234567'])('%j geçersiz', (phone) => {
      expect(messageOf({ phone }, 'phone')).toContain('Telefon numarası geçerli değil')
    })
  })

  describe('e-posta', () => {
    it.each(['info@mht.com', 'ad.soyad@firma.com.tr', ''])('%j geçerli', (email) => {
      expect(parse({ email }).success).toBe(true)
    })
    it.each(['info', 'info@', '@mht.com', 'info@mht', 'a b@mht.com'])('%j geçersiz', (email) => {
      expect(messageOf({ email }, 'email')).toContain('E-posta adresi geçerli değil')
    })
  })

  describe('logo', () => {
    it('PNG ve JPEG veri URL’sini kabul eder', () => {
      expect(parse({ logo: PNG }).success).toBe(true)
      expect(parse({ logo: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }).success).toBe(true)
    })
    it.each([
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:text/html;base64,PGgxPg==',
      'data:image/png;base64,',
      'https://example.com/logo.png',
      'logo.png'
    ])('%j değerini reddeder', (logo) => {
      expect(messageOf({ logo }, 'logo')).toContain('PNG veya JPEG')
    })
    it('azami uzunluğu aşan logoyu reddeder', () => {
      const body = 'A'.repeat(MAX_LOGO_DATA_URL_LENGTH)
      expect(messageOf({ logo: `data:image/png;base64,${body}` }, 'logo')).toContain('512 KB')
    })
  })

  it('bilinmeyen alanı reddeder', () => {
    expect(parse({ ekstra: 'x' }).success).toBe(false)
  })

  it('alan eksikse reddeder', () => {
    const rest: Partial<typeof valid> = { ...valid }
    delete rest.logo
    expect(companyInfoSchema.safeParse(rest).success).toBe(false)
  })
})
