import { describe, expect, it } from 'vitest'
import type { MonthlyTotals } from '@shared/schemas/dashboard'
import {
  axisLabel,
  axisMax,
  barPercent,
  barTitle,
  cashflowChart,
  chartMax,
  chartSummary,
  invoiceStatusRows,
  isChartEmpty,
  monthFullLabel,
  monthShortLabel,
  salesChart
} from './chart-model'

const months: MonthlyTotals[] = [
  { month: '2026-11', sales: 10_000, cashIn: 4_000, cashOut: 1_000 },
  { month: '2026-12', sales: 0, cashIn: 0, cashOut: 2_500 },
  { month: '2027-01', sales: 25_000, cashIn: 30_000, cashOut: 0 }
]

describe('ay etiketleri', () => {
  it('kısa etiket yılsız', () => {
    expect(monthShortLabel('2026-11')).toBe('Kas')
    expect(monthShortLabel('2027-01')).toBe('Oca')
  })

  it('tam etiket', () => {
    expect(monthFullLabel('2026-08')).toBe('Ağustos 2026')
  })
})

describe('grafik kurucuları', () => {
  it('aylık satış: KDV hariç satış serisi, ay sırası korunur', () => {
    const chart = salesChart(months)
    expect(chart.categories).toEqual(['Kas', 'Ara', 'Oca'])
    expect(chart.categoryTitles).toEqual(['Kasım 2026', 'Aralık 2026', 'Ocak 2027'])
    expect(chart.series).toEqual([
      { label: 'Satış (KDV hariç)', values: [10_000, 0, 25_000], tone: 'primary' }
    ])
  })

  it('nakit akışı: giriş ve çıkış serileri durum renkleri kullanmaz', () => {
    const chart = cashflowChart(months)
    expect(chart.series.map((s) => [s.label, s.values, s.tone])).toEqual([
      ['Giriş', [4_000, 0, 30_000], 'primary'],
      ['Çıkış', [1_000, 2_500, 0], 'navy']
    ])
  })

  it('tüm değerler sıfırsa grafik boştur', () => {
    const zero = months.map((m) => ({ ...m, sales: 0, cashIn: 0, cashOut: 0 }))
    expect(isChartEmpty(salesChart(zero))).toBe(true)
    expect(isChartEmpty(cashflowChart(zero))).toBe(true)
    expect(isChartEmpty(salesChart(months))).toBe(false)
  })

  it('tavan tüm serilerden hesaplanır', () => {
    expect(chartMax(cashflowChart(months))).toBe(30_000)
  })

  it('metin özeti ve çubuk ipucu tam ay adı ve TL tutarı içerir', () => {
    const chart = cashflowChart(months)
    expect(chartSummary(chart)).toContain('Giriş: Kasım 2026 40,00 ₺')
    const out = chart.series[1]
    if (!out) throw new Error('çıkış serisi yok')
    expect(barTitle(chart, out, 1)).toBe('Aralık 2026 · Çıkış: 25,00 ₺')
  })
})

describe('eksen', () => {
  it.each([
    [0, 0],
    [1, 100],
    [9_900, 10_000],
    [12_000, 20_000],
    [24_000, 25_000],
    [3_298_000, 5_000_000],
    [10_000_000, 10_000_000],
    [10_000_100, 20_000_000]
  ])('%i kuruş için tavan %i', (max, expected) => {
    expect(axisMax(max)).toBe(expected)
  })

  it('etiket kuruşsuz TL', () => {
    expect(axisLabel(4_000_000)).toBe('40.000 ₺')
    expect(axisLabel(12_550)).toBe('125 ₺')
    expect(axisLabel(0)).toBe('0 ₺')
  })

  it('çubuk yüksekliği tavana oranlıdır; sıfır ve negatif 0', () => {
    expect(barPercent(12_000, 20_000)).toBe(60)
    expect(barPercent(1, 1_000_000)).toBe(1)
    expect(barPercent(0, 100)).toBe(0)
    expect(barPercent(-5, 100)).toBe(0)
    expect(barPercent(10, 0)).toBe(0)
  })
})

describe('fatura durumu', () => {
  it('adet payı ve metin', () => {
    const rows = invoiceStatusRows([
      { status: 'PAID', count: 3, amount: 36_000 },
      { status: 'PARTIAL', count: 1, amount: 12_000 },
      { status: 'UNPAID', count: 0, amount: 0 },
      { status: 'DRAFT', count: 0, amount: 0 },
      { status: 'CANCELLED', count: 0, amount: 0 }
    ])
    expect(rows.map((r) => [r.label, r.percent, r.text])).toEqual([
      ['Ödendi', 75, '3 fatura · 360,00 ₺'],
      ['Kısmi ödendi', 25, '1 fatura · 120,00 ₺'],
      ['Ödenmedi', 0, '0 fatura · 0,00 ₺'],
      ['Taslak', 0, '0 fatura · 0,00 ₺'],
      ['İptal', 0, '0 fatura · 0,00 ₺']
    ])
  })

  it('hiç fatura yoksa paylar sıfır', () => {
    expect(invoiceStatusRows([{ status: 'PAID', count: 0, amount: 0 }])[0]?.percent).toBe(0)
  })
})
