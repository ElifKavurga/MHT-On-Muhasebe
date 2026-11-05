import { describe, expect, it } from 'vitest'
import type { AccountPartyRecord } from '@shared/types/account-party'
import {
  EMPTY_CUSTOMER_FORM,
  codeHint,
  convertFormValues,
  formTitle,
  serverFieldErrors,
  successMessage,
  toFormValues
} from './customer-form-model'

const record: AccountPartyRecord = {
  id: 7,
  code: 'CARI-0007',
  name: 'Beta Ltd',
  type: 'BOTH',
  taxOffice: 'Kadıköy',
  taxNumber: '1234567890',
  phone: null,
  email: 'info@beta.com',
  address: null,
  paymentTermDays: 30,
  creditLimit: 125_050,
  alacakBakiye: 999,
  borcBakiye: 111,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

const valid = { ...EMPTY_CUSTOMER_FORM, name: 'Örnek Ticaret' }

describe('toFormValues', () => {
  it('ekleme modunda boş form verir', () => {
    expect(toFormValues({ mode: 'create' })).toEqual(EMPTY_CUSTOMER_FORM)
  })

  it('düzenleme modunda kaydı doldurur; null alanlar boş metin, limit TL metni olur', () => {
    expect(toFormValues({ mode: 'edit', record })).toEqual({
      code: 'CARI-0007',
      name: 'Beta Ltd',
      type: 'BOTH',
      taxOffice: 'Kadıköy',
      taxNumber: '1234567890',
      phone: '',
      email: 'info@beta.com',
      address: '',
      paymentTermDays: '30',
      creditLimit: '1.250,50'
    })
  })

  it('bakiyeleri forma almaz', () => {
    const values = toFormValues({ mode: 'edit', record })
    expect(values).not.toHaveProperty('alacakBakiye')
    expect(values).not.toHaveProperty('borcBakiye')
  })

  it('düzenleme değerleri değişmeden dönüştürülünce aynı kuruş değerini verir', () => {
    const result = convertFormValues(toFormValues({ mode: 'edit', record }))
    expect(result.ok && result.input.creditLimit).toBe(125_050)
  })
})

describe('mod metinleri', () => {
  it('ekleme ve düzenleme için başlık, kod ipucu ve bildirim farklıdır', () => {
    const edit = { mode: 'edit', record } as const
    expect(formTitle({ mode: 'create' })).toBe('Yeni cari')
    expect(formTitle(edit)).toBe('Cari düzenle')
    expect(codeHint({ mode: 'create' })).toContain('otomatik')
    expect(codeHint(edit)).toContain('korunur')
    expect(successMessage({ mode: 'create' })).toBe('Cari eklendi')
    expect(successMessage(edit)).toBe('Cari güncellendi')
  })
})

describe('convertFormValues', () => {
  it('kredi limitini TL metninden tam sayı kuruşa çevirir', () => {
    const cases: [string, number][] = [
      ['1.250,50', 125_050],
      ['12,5', 1250],
      ['12', 1200],
      ['₺ 0,99', 99],
      ['', 0],
      ['0,00', 0]
    ]
    for (const [text, cents] of cases) {
      const result = convertFormValues({ ...valid, creditLimit: text })
      expect(result.ok && result.input.creditLimit).toBe(cents)
    }
  })

  it('geçersiz tutarı alan hatasıyla reddeder, negatifi de', () => {
    for (const text of ['abc', '12.50', '-5,00']) {
      const result = convertFormValues({ ...valid, creditLimit: text })
      expect(result.ok).toBe(false)
      expect(!result.ok && result.fieldErrors.creditLimit).toBeDefined()
    }
  })

  it('vade gününü sayıya çevirir; boş 0 sayılır', () => {
    const a = convertFormValues({ ...valid, paymentTermDays: '45' })
    expect(a.ok && a.input.paymentTermDays).toBe(45)
    const b = convertFormValues({ ...valid, paymentTermDays: '' })
    expect(b.ok && b.input.paymentTermDays).toBe(0)
  })

  it('geçersiz vade gününü reddeder', () => {
    const text = convertFormValues({ ...valid, paymentTermDays: '1,5' })
    expect(!text.ok && text.fieldErrors.paymentTermDays).toBe('Vade günü tam sayı olmalı')
    const big = convertFormValues({ ...valid, paymentTermDays: '400' })
    expect(!big.ok && big.fieldErrors.paymentTermDays).toBe('Vade günü en fazla 365 olmalı')
  })

  it('şema hatalarını Türkçe ve alan bazında verir', () => {
    const result = convertFormValues({
      ...valid,
      name: 'A',
      taxNumber: '123',
      phone: 'abc',
      email: 'x@'
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.fieldErrors.name).toBe('Cari adı en az 2 karakter olmalı')
      expect(result.fieldErrors.taxNumber).toContain('10 haneli')
      expect(result.fieldErrors.phone).toContain('Telefon numarası geçerli değil')
      expect(result.fieldErrors.email).toContain('E-posta adresi geçerli değil')
    }
  })

  it('geçerli formda girdi bakiye alanı içermez', () => {
    const result = convertFormValues({ ...valid, code: 'cari-1' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.input).not.toHaveProperty('alacakBakiye')
      expect(Object.keys(result.input).sort()).toEqual(Object.keys(EMPTY_CUSTOMER_FORM).sort())
    }
  })
})

describe('serverFieldErrors', () => {
  it('forma ait alanların ilk mesajını alır, bilinmeyen anahtarları atar', () => {
    expect(
      serverFieldErrors({ code: ['Bu cari kodu kullanılıyor', 'ikinci'], _: ['genel'], x: ['y'] })
    ).toEqual({ code: 'Bu cari kodu kullanılıyor' })
    expect(serverFieldErrors(undefined)).toEqual({})
  })
})
