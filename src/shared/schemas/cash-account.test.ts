import { describe, expect, it } from 'vitest'
import {
  EMPTY_CASH_ACCOUNT_FORM,
  cashAccountInputSchema,
  isValidTurkishIban,
  normalizeIban
} from './cash-account'

const VALID_IBAN = 'TR330006100519786457841326'

const valid = { ...EMPTY_CASH_ACCOUNT_FORM, name: 'Ana kasa' }
const parse = (patch: Record<string, unknown>) =>
  cashAccountInputSchema.safeParse({ ...valid, ...patch })
const messageOf = (patch: Record<string, unknown>, field: string): string | undefined => {
  const result = parse(patch)
  return result.success ? undefined : result.error.issues.find((i) => i.path[0] === field)?.message
}

describe('IBAN yardımcıları', () => {
  it('boşlukları siler ve büyük harfe çevirir', () => {
    expect(normalizeIban(' tr33 0006 1005 1978 6457 8413 26 ')).toBe(VALID_IBAN)
  })

  it('geçerli Türk IBAN ını kabul eder', () => {
    expect(isValidTurkishIban(VALID_IBAN)).toBe(true)
  })

  it('sağlama toplamı, uzunluk ve ülke kodunu denetler', () => {
    expect(isValidTurkishIban('TR330006100519786457841327')).toBe(false)
    expect(isValidTurkishIban('TR33000610051978645784132')).toBe(false)
    expect(isValidTurkishIban('DE89370400440532013000')).toBe(false)
    expect(isValidTurkishIban('TR33000610051978645784132A')).toBe(false)
    expect(isValidTurkishIban('')).toBe(false)
  })
})

describe('cashAccountInputSchema', () => {
  it('yalnızca ad ve tür dolu olsa da geçer; kod boş kalırsa otomatik verilecektir', () => {
    const result = parse({})
    expect(result.success && result.data).toMatchObject({ code: '', bankName: '', iban: '' })
  })

  it('banka hesabı tüm alanlarla geçer; IBAN normalleştirilir, metinler kırpılır', () => {
    const result = parse({
      code: 'KSA-0001',
      name: '  Vadesiz TL ',
      type: 'BANK',
      bankName: ' Örnek Bankası ',
      iban: 'tr33 0006 1005 1978 6457 8413 26',
      accountNumber: '12345-678'
    })
    expect(result.success && result.data).toMatchObject({
      name: 'Vadesiz TL',
      bankName: 'Örnek Bankası',
      iban: VALID_IBAN
    })
  })

  it('banka ve POS için banka bilgileri isteğe bağlıdır', () => {
    expect(parse({ type: 'BANK' }).success).toBe(true)
    expect(parse({ type: 'POS' }).success).toBe(true)
    expect(parse({ type: 'POS', bankName: 'Örnek Bankası' }).success).toBe(true)
  })

  it('kasa hesabında banka bilgisi reddedilir', () => {
    for (const field of ['bankName', 'iban', 'accountNumber']) {
      const patch = { [field]: field === 'iban' ? VALID_IBAN : 'x1' }
      expect(messageOf(patch, field)).toContain('Kasa hesabında banka bilgisi olmaz')
    }
  })

  it('ad en az 2 karakter olmalı', () => {
    expect(messageOf({ name: 'K' }, 'name')).toBe('Hesap adı en az 2 karakter olmalı')
    expect(messageOf({ name: '  ' }, 'name')).toBeDefined()
  })

  it('tür yalnızca CASH, BANK veya POS olabilir', () => {
    for (const type of ['CASH', 'BANK', 'POS']) expect(parse({ type }).success).toBe(true)
    expect(messageOf({ type: 'OTHER' }, 'type')).toBe('Hesap türü kasa, banka veya POS olmalı')
  })

  it('kod biçimini denetler', () => {
    expect(parse({ code: 'KSA-0001' }).success).toBe(true)
    expect(messageOf({ code: 'ksa 001' }, 'code')).toContain('harf, rakam ve tire')
  })

  it('geçersiz IBAN Türkçe alan hatası verir', () => {
    expect(messageOf({ type: 'BANK', iban: 'TR12' }, 'iban')).toContain('IBAN geçerli değil')
    expect(messageOf({ type: 'BANK', iban: 'TR330006100519786457841327' }, 'iban')).toContain(
      'IBAN geçerli değil'
    )
  })

  it('hesap numarası biçimini denetler', () => {
    expect(messageOf({ type: 'BANK', accountNumber: 'ab#' }, 'accountNumber')).toContain(
      'yalnızca harf, rakam'
    )
  })

  it('bakiye alanını girdide kabul etmez', () => {
    expect(parse({ balance: 100 }).success).toBe(false)
    expect(parse({ openingBalance: 100 }).success).toBe(false)
  })
})
