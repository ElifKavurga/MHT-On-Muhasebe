import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysBetween,
  lastMonths,
  monthRange,
  previousMonthToDate,
  previousPeriod
} from './period'

describe('monthRange', () => {
  it.each([
    ['2026-12-15', '2026-12-01', '2026-12-31'],
    ['2026-02-01', '2026-02-01', '2026-02-28'],
    ['2028-02-29', '2028-02-01', '2028-02-29'],
    ['2026-04-30', '2026-04-01', '2026-04-30']
  ])('%s -> %s … %s', (day, startDate, endDate) => {
    expect(monthRange(day)).toEqual({ startDate, endDate })
  })
})

describe('previousPeriod', () => {
  it('tam ay için önceki takvim ayı', () => {
    expect(previousPeriod({ startDate: '2026-12-01', endDate: '2026-12-31' })).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-11-30'
    })
    expect(previousPeriod({ startDate: '2026-03-01', endDate: '2026-03-31' })).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28'
    })
  })

  it('ocak için önceki yılın aralığı', () => {
    expect(previousPeriod({ startDate: '2026-01-01', endDate: '2026-01-31' })).toEqual({
      startDate: '2025-12-01',
      endDate: '2025-12-31'
    })
  })

  it('birden fazla tam ay için aynı sayıda önceki ay', () => {
    expect(previousPeriod({ startDate: '2026-01-01', endDate: '2026-03-31' })).toEqual({
      startDate: '2025-10-01',
      endDate: '2025-12-31'
    })
    expect(previousPeriod({ startDate: '2026-01-01', endDate: '2026-12-31' })).toEqual({
      startDate: '2025-01-01',
      endDate: '2025-12-31'
    })
  })

  it('ay sınırına oturmayan aralıkta aynı gün sayısı, hemen öncesi', () => {
    expect(previousPeriod({ startDate: '2026-02-10', endDate: '2026-02-16' })).toEqual({
      startDate: '2026-02-03',
      endDate: '2026-02-09'
    })
    expect(previousPeriod({ startDate: '2026-03-01', endDate: '2026-03-15' })).toEqual({
      startDate: '2026-02-14',
      endDate: '2026-02-28'
    })
  })

  it('tek günlük aralık ve yaz saati geçişi', () => {
    expect(previousPeriod({ startDate: '2026-03-30', endDate: '2026-03-30' })).toEqual({
      startDate: '2026-03-29',
      endDate: '2026-03-29'
    })
  })
})

describe('previousMonthToDate', () => {
  it.each([
    ['2026-12-15', '2026-11-01', '2026-11-15'],
    ['2026-12-01', '2026-11-01', '2026-11-01'],
    ['2026-01-10', '2025-12-01', '2025-12-10'],
    ['2026-03-31', '2026-02-01', '2026-02-28'],
    ['2028-03-30', '2028-02-01', '2028-02-29'],
    ['2026-12-31', '2026-11-01', '2026-11-30']
  ])('%s -> %s … %s', (day, startDate, endDate) => {
    expect(previousMonthToDate(day)).toEqual({ startDate, endDate })
  })
})

describe('addDays / daysBetween', () => {
  it('ay ve yıl sınırını geçer; yaz saatinden etkilenmez', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(daysBetween('2026-02-15', '2026-02-10')).toBe(-5)
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })
})

describe('lastMonths', () => {
  it('bu ay dahil son N ay, yıl sınırıyla', () => {
    expect(lastMonths('2026-02-15', 3)).toEqual({
      months: ['2025-12', '2026-01', '2026-02'],
      startDate: '2025-12-01',
      endDate: '2026-02-28'
    })
  })
})
