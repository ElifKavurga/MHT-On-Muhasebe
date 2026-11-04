import { describe, expect, it } from 'vitest'
import { formatTL, parseTLToCents, tryParseTLToCents } from './currency'

describe('formatTL', () => {
  it.each([
    [0, '0,00 ₺'],
    [5, '0,05 ₺'],
    [50, '0,50 ₺'],
    [1250, '12,50 ₺'],
    [99999, '999,99 ₺'],
    [100000, '1.000,00 ₺'],
    [123456789, '1.234.567,89 ₺'],
    [-1250, '-12,50 ₺'],
    [-5, '-0,05 ₺'],
    [Number.MAX_SAFE_INTEGER, '90.071.992.547.409,91 ₺']
  ])('%i kuruş -> %s', (cents, expected) => {
    expect(formatTL(cents)).toBe(expected)
  })

  it('sembolsüz biçim verir', () => {
    expect(formatTL(123450, { symbol: false })).toBe('1.234,50')
    expect(formatTL(-5, { symbol: false })).toBe('-0,05')
  })

  it('-0 değerini eksi işaretsiz yazar', () => {
    expect(formatTL(-0)).toBe('0,00 ₺')
  })

  it.each([12.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'tam sayı olmayan %s değerini reddeder',
    (value) => {
      expect(() => formatTL(value)).toThrow(RangeError)
    }
  )
})

describe('parseTLToCents (metin)', () => {
  it.each([
    ['12,50', 1250],
    ['12,5', 1250],
    ['12', 1200],
    ['0', 0],
    ['0,05', 5],
    [',50', 50],
    ['1250', 125000],
    ['1.250', 125000],
    ['1.250,50', 125050],
    ['1.234.567,89', 123456789],
    ['-12,50', -1250],
    ['+5', 500],
    ['₺ 12,50', 1250],
    ['12,50 ₺', 1250],
    ['12,50 TL', 1250],
    ['12,50 tl', 1250],
    ['  12,50  ', 1250]
  ])('%j -> %i', (text, expected) => {
    expect(parseTLToCents(text)).toBe(expected)
  })

  it('üçüncü ondalık hane için kuruşa yarıdan yukarı yuvarlar', () => {
    expect(parseTLToCents('0,004')).toBe(0)
    expect(parseTLToCents('0,005')).toBe(1)
    expect(parseTLToCents('12,344')).toBe(1234)
    expect(parseTLToCents('12,345')).toBe(1235)
    expect(parseTLToCents('12,3449')).toBe(1234)
    expect(parseTLToCents('-0,005')).toBe(-1)
    expect(parseTLToCents('-12,345')).toBe(-1235)
  })

  it('sıfır sonucunu -0 yapmaz', () => {
    expect(Object.is(parseTLToCents('-0'), 0)).toBe(true)
    expect(Object.is(parseTLToCents('-0,001'), 0)).toBe(true)
  })

  it.each([
    '',
    '   ',
    '-',
    'abc',
    '12.50',
    '1.25',
    '1250.5',
    '1.2500,00',
    '1.2.3',
    '1,2,3',
    '12,',
    '--5',
    '12 50',
    '₺',
    '12,50 USD',
    '99999999999999999,00'
  ])('geçersiz %j girdisini null yapar', (text) => {
    expect(tryParseTLToCents(text)).toBeNull()
    expect(() => parseTLToCents(text)).toThrow(RangeError)
  })
})

describe('parseTLToCents (sayı)', () => {
  it.each([
    [12.5, 1250],
    [12, 1200],
    [0, 0],
    [19.99, 1999],
    [1.15, 115],
    [-12.5, -1250]
  ])('%d TL -> %i kuruş', (value, expected) => {
    expect(parseTLToCents(value)).toBe(expected)
  })

  it('kayan nokta hatalarından etkilenmez', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(parseTLToCents(0.1 + 0.2)).toBe(30)
    expect(1.005 * 100).toBeLessThan(100.5)
    expect(parseTLToCents(1.005)).toBe(101)
    expect(parseTLToCents(-2.675)).toBe(-268)
  })

  it.each([Number.NaN, Infinity, -Infinity, 1e15, 1e21])('%s değerini reddeder', (value) => {
    expect(tryParseTLToCents(value)).toBeNull()
    expect(() => parseTLToCents(value)).toThrow(RangeError)
  })
})

describe('formatTL ve parseTLToCents birlikte', () => {
  it('biçimlenmiş tutar aynı kuruşa geri çevrilir', () => {
    for (const cents of [0, 1, 99, 100, 1250, 123456789, -1250, -1, 987654321012]) {
      expect(parseTLToCents(formatTL(cents))).toBe(cents)
      expect(parseTLToCents(formatTL(cents, { symbol: false }))).toBe(cents)
    }
  })
})
