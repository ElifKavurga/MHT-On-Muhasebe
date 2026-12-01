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
  criticalStockText,
  dueLabel,
  dueTone,
  duesSummaryText,
  loadCriticalStock,
  loadUpcomingDues
} from './dashboard-model'

describe('yaklaşan vadeler', () => {
  it('durum gün farkına göre belirlenir', () => {
    expect(dueTone(-1)).toBe('overdue')
    expect(dueTone(0)).toBe('soon')
    expect(dueTone(7)).toBe('soon')
  })

  it('durum metni renge ek olarak yazıyla verilir', () => {
    expect(dueLabel(-2)).toBe('2 gün gecikti')
    expect(dueLabel(0)).toBe('Bugün')
    expect(dueLabel(3)).toBe('3 gün kaldı')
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

describe('vade ve kritik stok metinleri', () => {
  it('vade özeti yalnızca olan grupları söyler', () => {
    const base = { soonDays: 7, items: [] }
    expect(
      duesSummaryText({
        ...base,
        overdue: { count: 2, amount: 120_000 },
        upcoming: { count: 3, amount: 84_000 }
      })
    ).toBe('2 geciken (1.200,00 ₺) · 7 gün içinde 3 (840,00 ₺)')
    expect(
      duesSummaryText({
        ...base,
        overdue: { count: 0, amount: 0 },
        upcoming: { count: 1, amount: 100 }
      })
    ).toBe('7 gün içinde 1 (1,00 ₺)')
  })

  it('kritik stok metni; eksi stokta ayrı ifade', () => {
    const item = { productId: 1, code: null, name: 'Kalem', unit: 'ADET', criticalLevel: 5 }
    expect(criticalStockText({ ...item, stock: 3 })).toBe('3 ADET · kritik seviye 5')
    expect(criticalStockText({ ...item, stock: -2 })).toBe('-2 ADET · stok eksiye düştü')
  })

  it('yükleyiciler hata durumunu döner', async () => {
    const api = {
      getUpcomingDues: () => Promise.reject(new Error('x')),
      getCriticalStock: () =>
        Promise.resolve({
          ok: false as const,
          code: 'UNAUTHORIZED' as const,
          message: 'Oturum yok'
        })
    }
    expect(await loadUpcomingDues(api)).toEqual({
      status: 'error',
      message: 'Yaklaşan vadeler yüklenemedi'
    })
    expect(await loadCriticalStock(api)).toEqual({ status: 'error', message: 'Oturum yok' })
  })
})
