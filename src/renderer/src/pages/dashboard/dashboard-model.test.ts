import { describe, expect, it } from 'vitest'
import { ACTIVITY_KINDS } from '@shared/schemas/dashboard'
import {
  ACTIVITIES_ERROR_MESSAGE,
  ACTIVITY_LABELS,
  ACTIVITY_TAG_COLOR,
  SUMMARY_ERROR_MESSAGE,
  loadRecentActivities,
  loadSummary,
  SAMPLE_CASHFLOW_CHART,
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
  it('tutarlar TL biçiminde gösterilir', () => {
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

describe('özet yükleyicileri', () => {
  const summary = {
    totalSales: 1,
    totalPurchases: 2,
    cashAssets: 3,
    cashByType: { cash: 3, bank: 0, pos: 0 },
    totalReceivable: 4,
    totalPayable: 5,
    period: {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      netSales: 0,
      grossSales: 0,
      invoiceCount: 0
    },
    previousPeriod: {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      netSales: 0,
      grossSales: 0,
      invoiceCount: 0
    }
  }

  it('başarılı yanıtta hazır durum döner', async () => {
    const api = {
      getSummary: () => Promise.resolve({ ok: true as const, data: summary }),
      getRecentActivities: () => Promise.resolve({ ok: true as const, data: { items: [] } })
    }
    expect(await loadSummary(api)).toEqual({ status: 'ready', data: summary })
    expect(await loadRecentActivities(api)).toEqual({ status: 'ready', data: [] })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu döner', async () => {
    const failure = {
      ok: false as const,
      code: 'UNAUTHORIZED' as const,
      message: 'Oturum bulunamadı. Yeniden giriş yapın.'
    }
    const api = {
      getSummary: () => Promise.resolve(failure),
      getRecentActivities: () => Promise.resolve(failure)
    }
    expect(await loadSummary(api)).toEqual({ status: 'error', message: failure.message })
    expect(await loadRecentActivities(api)).toEqual({ status: 'error', message: failure.message })
  })

  it('özel durumda sabit hata mesajı döner', async () => {
    const api = {
      getSummary: () => Promise.reject(new Error('x')),
      getRecentActivities: () => Promise.reject(new Error('x'))
    }
    expect(await loadSummary(api)).toEqual({ status: 'error', message: SUMMARY_ERROR_MESSAGE })
    expect(await loadRecentActivities(api)).toEqual({
      status: 'error',
      message: ACTIVITIES_ERROR_MESSAGE
    })
  })
})

describe('son işlem türleri', () => {
  it('her tür için etiket ve etiket rengi vardır', () => {
    for (const kind of ACTIVITY_KINDS) {
      expect(ACTIVITY_LABELS[kind]).not.toBe('')
      expect(ACTIVITY_TAG_COLOR[kind]).not.toBe('')
    }
  })
})
