import { describe, expect, it } from 'vitest'
import {
  EMPTY_ACCOUNT_PARTY_FORM,
  accountPartyBalanceSchema,
  accountPartyInputSchema
} from './account-party'

const valid = { ...EMPTY_ACCOUNT_PARTY_FORM, name: 'Örnek Ticaret' }
const parse = (patch: Record<string, unknown>) =>
  accountPartyInputSchema.safeParse({ ...valid, ...patch })
const messageOf = (patch: Record<string, unknown>, field: string): string | undefined => {
  const result = parse(patch)
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message
}

describe('accountPartyInputSchema', () => {
  it('yalnızca ad dolu olsa da geçer; kod boş kalırsa otomatik verilecektir', () => {
    const result = parse({})
    expect(result.success && result.data.code).toBe('')
  })

  it('tüm alanlar geçerliyse geçer ve metinleri kırpar', () => {
    const result = parse({
      code: 'CARI-001',
      name: '  Örnek Ticaret ',
      type: 'BOTH',
      taxOffice: ' Kadıköy ',
      taxNumber: '1234567890',
      phone: '0532 123 45 67',
      email: 'info@ornek.com',
      address: 'Moda Cad. 1',
      paymentTermDays: 30,
      creditLimit: 5_000_000
    })
    expect(result.success && result.data.name).toBe('Örnek Ticaret')
    expect(result.success && result.data.taxOffice).toBe('Kadıköy')
  })

  it('ad en az 2 karakter olmalı', () => {
    expect(messageOf({ name: 'A' }, 'name')).toBe('Cari adı en az 2 karakter olmalı')
    expect(messageOf({ name: '  ' }, 'name')).toBeDefined()
  })

  it('tür yalnızca üç değerden biri olabilir', () => {
    for (const type of ['CUSTOMER', 'SUPPLIER', 'BOTH']) expect(parse({ type }).success).toBe(true)
    expect(messageOf({ type: 'OTHER' }, 'type')).toBe(
      'Cari türü müşteri, tedarikçi veya ikisi olmalı'
    )
  })

  it('kod biçimini denetler', () => {
    expect(parse({ code: 'CARI-001' }).success).toBe(true)
    expect(messageOf({ code: 'cari 001' }, 'code')).toContain('harf, rakam ve tire')
  })

  it('vergi numarası, telefon ve e-posta Türkçe alan hatası verir', () => {
    expect(messageOf({ taxNumber: '123' }, 'taxNumber')).toContain('10 haneli')
    expect(messageOf({ phone: 'abc' }, 'phone')).toContain('Telefon numarası geçerli değil')
    expect(messageOf({ email: 'x@' }, 'email')).toContain('E-posta adresi geçerli değil')
    expect(parse({ taxNumber: '12345678901', phone: '+905321234567' }).success).toBe(true)
  })

  it('vade günü 0–365 tam sayı olmalı', () => {
    expect(messageOf({ paymentTermDays: -1 }, 'paymentTermDays')).toBeDefined()
    expect(messageOf({ paymentTermDays: 366 }, 'paymentTermDays')).toBeDefined()
    expect(messageOf({ paymentTermDays: 1.5 }, 'paymentTermDays')).toBeDefined()
  })

  it('kredi limiti tam sayı kuruş olmalı, kesirli veya negatif olamaz', () => {
    expect(messageOf({ creditLimit: 10.5 }, 'creditLimit')).toBe(
      'Kredi limiti tam sayı kuruş olmalı'
    )
    expect(messageOf({ creditLimit: -1 }, 'creditLimit')).toBe('Kredi limiti negatif olamaz')
  })

  it('bakiye alanını girdide kabul etmez', () => {
    expect(parse({ alacakBakiye: 100 }).success).toBe(false)
  })
})

describe('accountPartyBalanceSchema', () => {
  it('tam sayı kuruş bakiyeleri kabul eder', () => {
    expect(accountPartyBalanceSchema.safeParse({ alacakBakiye: 1250, borcBakiye: 0 }).success).toBe(
      true
    )
  })

  it('kesirli bakiyeyi reddeder', () => {
    expect(accountPartyBalanceSchema.safeParse({ alacakBakiye: 12.5, borcBakiye: 0 }).success).toBe(
      false
    )
  })
})
