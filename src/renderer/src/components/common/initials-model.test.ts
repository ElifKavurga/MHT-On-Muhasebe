import { describe, expect, it } from 'vitest'
import { BADGE_PALETTE, badgeColorsOf, initialsOf } from './initials-model'

describe('initialsOf', () => {
  it('iki sözcükte her sözcüğün ilk harfini alır', () => {
    expect(initialsOf('Anadolu Elektronik Sanayi A.Ş.')).toBe('AE')
    expect(initialsOf('Arslan Diş Kliniği')).toBe('AD')
  })

  it('tek sözcükte ilk iki harfi alır', () => {
    expect(initialsOf('Mehmet')).toBe('ME')
  })

  it('Türkçe büyük harf kurallarını uygular', () => {
    expect(initialsOf('ışık içecek')).toBe('Iİ')
  })

  it('fazla boşluk ve noktalamayı yok sayar', () => {
    expect(initialsOf('  koç   hukuk  ')).toBe('KH')
    expect(initialsOf('- Şahin Kırtasiye')).toBe('ŞK')
  })

  it('boş ya da harfsiz adda ? döner', () => {
    expect(initialsOf('')).toBe('?')
    expect(initialsOf('   ')).toBe('?')
    expect(initialsOf('123')).toBe('?')
  })
})

describe('badgeColorsOf', () => {
  it('aynı ad her zaman aynı renk çiftini verir', () => {
    expect(badgeColorsOf('Koç Hukuk Bürosu')).toEqual(badgeColorsOf('  koç hukuk bürosu '))
  })

  it('paletten bir çift döner', () => {
    expect(BADGE_PALETTE).toContainEqual(badgeColorsOf('Yılmaz Teknoloji A.Ş.'))
    expect(BADGE_PALETTE).toContainEqual(badgeColorsOf(''))
  })

  it('farklı adlar paletin birden çok rengine dağılır', () => {
    const names = ['Anadolu', 'Arslan', 'Aydın', 'Bilgi', 'Demir', 'Ege', 'Kaya', 'Koç', 'Marmara']
    const used = new Set(names.map((n) => badgeColorsOf(n).bg))
    expect(used.size).toBeGreaterThan(2)
  })
})
