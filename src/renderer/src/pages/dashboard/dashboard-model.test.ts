import { describe, expect, it } from 'vitest'
import {
  SAMPLE_CASHFLOW_CHART,
  SAMPLE_KPIS,
  SAMPLE_SALES_CHART,
  SAMPLE_UPCOMING_DUES,
  barPercent,
  chartMax,
  chartSummary,
  dueLabel,
  dueTone,
  kpiValueText
} from './dashboard-model'

describe('KPI kartları', () => {
  it('dört gösterge sırayla tanımlıdır', () => {
    expect(SAMPLE_KPIS.map((k) => k.label)).toEqual([
      'Toplam alacak',
      'Toplam borç',
      'Kasa/banka mevcudu',
      'Dönem cirosu'
    ])
  })

  it('tutarlar tam sayı kuruştur ve TL biçiminde gösterilir', () => {
    for (const kpi of SAMPLE_KPIS) expect(Number.isSafeInteger(kpi.cents)).toBe(true)
    expect(kpiValueText(18_450_000)).toBe('184.500,00 ₺')
    expect(kpiValueText(0)).toBe('0,00 ₺')
  })

  it('tutar yoksa tire gösterir', () => {
    expect(kpiValueText(null)).toBe('—')
  })
})

describe('grafik hesapları', () => {
  it('en büyük değer %100, diğerleri orantılı olur', () => {
    expect(barPercent(200, 200)).toBe(100)
    expect(barPercent(50, 200)).toBe(25)
    expect(barPercent(1, 3)).toBe(33)
  })

  it('sıfır, negatif veya geçersiz tavan 0 döner', () => {
    expect(barPercent(0, 100)).toBe(0)
    expect(barPercent(-5, 100)).toBe(0)
    expect(barPercent(10, 0)).toBe(0)
  })

  it('seriler kategori sayısıyla uyumludur', () => {
    for (const chart of [SAMPLE_SALES_CHART, SAMPLE_CASHFLOW_CHART])
      for (const s of chart.series) expect(s.values).toHaveLength(chart.categories.length)
  })

  it('tavan tüm serilerden hesaplanır', () => {
    expect(chartMax(SAMPLE_CASHFLOW_CHART)).toBe(24_300_000)
    expect(chartMax({ title: 'x', categories: [], series: [] })).toBe(0)
  })

  it('metin özeti kategorileri ve tutarları içerir', () => {
    expect(chartSummary(SAMPLE_SALES_CHART)).toContain('Oca 210.000,00 ₺')
  })
})

describe('yaklaşan vadeler', () => {
  it('durum gün farkına göre belirlenir', () => {
    expect(dueTone(-1)).toBe('overdue')
    expect(dueTone(0)).toBe('soon')
    expect(dueTone(7)).toBe('soon')
    expect(dueTone(8)).toBe('later')
  })

  it('durum metni renge ek olarak yazıyla verilir', () => {
    expect(dueLabel(-2)).toBe('2 gün gecikti')
    expect(dueLabel(0)).toBe('Bugün')
    expect(dueLabel(3)).toBe('3 gün kaldı')
    expect(SAMPLE_UPCOMING_DUES.length).toBeGreaterThan(0)
  })
})
