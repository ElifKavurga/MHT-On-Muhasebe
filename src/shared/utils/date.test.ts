import { describe, expect, it } from 'vitest'
import { dateOnlyToDate, dateToDateOnly, formatDate, formatDateTime, toDateOnly } from './date'

describe('formatDate', () => {
  it('UTC zaman damgasını Türkiye saatine göre gün.ay.yıl yazar', () => {
    expect(formatDate('2026-11-04T14:30:00.000Z')).toBe('04.11.2026')
  })

  it('gece yarısını geçen saatte Türkiye gününü kullanır', () => {
    expect(formatDate('2026-11-04T20:59:59Z')).toBe('04.11.2026')
    expect(formatDate('2026-11-04T21:00:00Z')).toBe('05.11.2026')
  })

  it('saat farkı içeren değeri kabul eder', () => {
    expect(formatDate('2026-11-04T23:30:00-05:00')).toBe('05.11.2026')
  })

  it('saat dilimsiz YYYY-MM-DD gününü dönüştürmeden gösterir', () => {
    expect(formatDate('2026-11-04')).toBe('04.11.2026')
    expect(formatDate('2028-02-29')).toBe('29.02.2028')
  })

  it('boş değer için boş metin döner', () => {
    expect(formatDate(null)).toBe('')
    expect(formatDate(undefined)).toBe('')
    expect(formatDate('')).toBe('')
  })

  it.each([
    'abc',
    '04.11.2026',
    '2026-13-01',
    '2026-02-30',
    '2027-02-29',
    '2026-11-04T14:30:00',
    '2026-11-04 14:30:00Z',
    '2026-11-04T25:00:00Z'
  ])('geçersiz %j değerini reddeder', (value) => {
    expect(() => formatDate(value)).toThrow(RangeError)
  })
})

describe('formatDateTime', () => {
  it('UTC zaman damgasını Türkiye saatiyle yazar', () => {
    expect(formatDateTime('2026-11-04T14:30:00.000Z')).toBe('04.11.2026 17:30')
    expect(formatDateTime('2026-07-01T00:05:00Z')).toBe('01.07.2026 03:05')
  })

  it('gece yarısını 00:30 olarak yazar, 24:30 yazmaz', () => {
    expect(formatDateTime('2026-11-04T21:30:00Z')).toBe('05.11.2026 00:30')
  })

  it('saat farkı içeren değeri kabul eder', () => {
    expect(formatDateTime('2026-11-04T17:30:00+03:00')).toBe('04.11.2026 17:30')
  })

  it('saniyesiz değeri kabul eder', () => {
    expect(formatDateTime('2026-11-04T14:30Z')).toBe('04.11.2026 17:30')
  })

  it('YYYY-MM-DD değerini yalnızca tarih olarak gösterir', () => {
    expect(formatDateTime('2026-11-04')).toBe('04.11.2026')
  })

  it('boş değer için boş metin döner, geçersizi reddeder', () => {
    expect(formatDateTime(null)).toBe('')
    expect(() => formatDateTime('dün')).toThrow(RangeError)
  })
})

describe('toDateOnly', () => {
  it('zaman damgasının Türkiye takvim gününü verir', () => {
    expect(toDateOnly('2026-11-04T20:59:59Z')).toBe('2026-11-04')
    expect(toDateOnly('2026-11-04T21:30:00Z')).toBe('2026-11-05')
  })

  it('YYYY-MM-DD değerini aynen döndürür, geçersizi reddeder', () => {
    expect(toDateOnly('2026-11-04')).toBe('2026-11-04')
    expect(() => toDateOnly('2026-02-30')).toThrow(RangeError)
  })
})

describe('tarih seçici dönüştürücüleri', () => {
  it('yerel Date değerini yerel gün alanlarından YYYY-MM-DD yapar', () => {
    expect(dateToDateOnly(new Date(2026, 10, 4, 23, 59))).toBe('2026-11-04')
    expect(dateToDateOnly(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05')
  })

  it('YYYY-MM-DD değerini yerel gece yarısı Date yapar', () => {
    const date = dateOnlyToDate('2026-11-04')
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 10, 4])
    expect([date.getHours(), date.getMinutes()]).toEqual([0, 0])
  })

  it('gidiş dönüşte aynı günü verir', () => {
    for (const day of ['2026-01-01', '2026-03-29', '2026-10-25', '2028-02-29', '2026-12-31']) {
      expect(dateToDateOnly(dateOnlyToDate(day))).toBe(day)
    }
  })

  it('geçersiz girdiyi reddeder', () => {
    expect(() => dateOnlyToDate('2026-02-30')).toThrow(RangeError)
    expect(() => dateOnlyToDate('04.11.2026')).toThrow(RangeError)
    expect(() => dateOnlyToDate('2026-11-04T10:00:00Z')).toThrow(RangeError)
    expect(() => dateToDateOnly(new Date('geçersiz'))).toThrow(RangeError)
  })
})
