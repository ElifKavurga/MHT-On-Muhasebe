import { describe, expect, it } from 'vitest'
import {
  RECOVERY_CODE_ALPHABET,
  generateRecoveryCode,
  normalizeRecoveryCode
} from './recovery-code'

const FORMAT = /^MHT-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/

describe('generateRecoveryCode', () => {
  it('MHT-XXXX-XXXX-XXXX biçiminde üretir', () => {
    for (let i = 0; i < 200; i++) expect(generateRecoveryCode()).toMatch(FORMAT)
  })

  it('karışan karakterleri (0, O, 1, I, L) kullanmaz', () => {
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(31)
    for (const ch of ['0', 'O', '1', 'I', 'L']) expect(RECOVERY_CODE_ALPHABET).not.toContain(ch)
  })

  it('her çağrıda farklı kod üretir', () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateRecoveryCode()))
    expect(codes.size).toBe(2000)
  })

  it('alfabenin tüm karakterlerini kullanır (sapmasız dağılım için kaba kontrol)', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 500; i++) {
      for (const ch of generateRecoveryCode().slice(4).replace(/-/g, '')) seen.add(ch)
    }
    expect(seen.size).toBe(RECOVERY_CODE_ALPHABET.length)
  })

  it('rastgele kaynağı alfabe uzunluğuyla çağırır ve sonucu karakter olarak kullanır', () => {
    const maxes: number[] = []
    let n = 0
    const code = generateRecoveryCode((max) => {
      maxes.push(max)
      return n++ % max
    })
    expect(new Set(maxes)).toEqual(new Set([31]))
    expect(maxes).toHaveLength(12)
    expect(code).toBe('MHT-2345-6789-ABCD')
  })
})

describe('normalizeRecoveryCode', () => {
  it('önek ve tireleri atar, büyük harfe çevirir', () => {
    expect(normalizeRecoveryCode('MHT-ABCD-EFGH-JKMN')).toBe('ABCDEFGHJKMN')
    expect(normalizeRecoveryCode('mht-abcd-efgh-jkmn')).toBe('ABCDEFGHJKMN')
  })

  it('tiresiz, boşluklu ve öneksiz girişleri aynı sonuca çevirir', () => {
    const expected = 'ABCDEFGHJKMN'
    expect(normalizeRecoveryCode('MHTABCDEFGHJKMN')).toBe(expected)
    expect(normalizeRecoveryCode(' mht abcd efgh jkmn ')).toBe(expected)
    expect(normalizeRecoveryCode('ABCD-EFGH-JKMN')).toBe(expected)
  })

  it('üretilen kodun normal biçimi 12 karakterdir', () => {
    expect(normalizeRecoveryCode(generateRecoveryCode())).toHaveLength(12)
  })

  it('12 karakterlik gövdesi MHT ile başlayan kodu yanlış kırpmaz', () => {
    // Gövde "MHTAB..." gibi başlasa da önek yalnızca 15 karakterlik girişte atılır.
    expect(normalizeRecoveryCode('MHT-MHTA-BCDE-FGHJ')).toBe('MHTABCDEFGHJ')
    expect(normalizeRecoveryCode('MHTABCDEFGHJ')).toBe('MHTABCDEFGHJ')
  })
})
