import { describe, expect, it } from 'vitest'
import { ACTIVITY_KINDS } from '@shared/schemas/dashboard'
import {
  ACTIVITIES_ERROR_MESSAGE,
  ACTIVITY_LABELS,
  ACTIVITY_TAG_COLOR,
  CHARTS_ERROR_MESSAGE,
  SUMMARY_ERROR_MESSAGE,
  loadCharts,
  loadRecentActivities,
  loadSummary,
  SAMPLE_UPCOMING_DUES,
  dueLabel,
  dueTone
} from './dashboard-model'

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
      getRecentActivities: () => Promise.resolve({ ok: true as const, data: { items: [] } }),
      getCharts: () => Promise.reject(new Error('kullanılmıyor'))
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
      getRecentActivities: () => Promise.resolve(failure),
      getCharts: () => Promise.resolve(failure)
    }
    expect(await loadSummary(api)).toEqual({ status: 'error', message: failure.message })
    expect(await loadRecentActivities(api)).toEqual({ status: 'error', message: failure.message })
    expect(await loadCharts(api)).toEqual({ status: 'error', message: failure.message })
  })

  it('özel durumda sabit hata mesajı döner', async () => {
    const api = {
      getSummary: () => Promise.reject(new Error('x')),
      getRecentActivities: () => Promise.reject(new Error('x')),
      getCharts: () => Promise.reject(new Error('x'))
    }
    expect(await loadSummary(api)).toEqual({ status: 'error', message: SUMMARY_ERROR_MESSAGE })
    expect(await loadRecentActivities(api)).toEqual({
      status: 'error',
      message: ACTIVITIES_ERROR_MESSAGE
    })
    expect(await loadCharts(api)).toEqual({ status: 'error', message: CHARTS_ERROR_MESSAGE })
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
