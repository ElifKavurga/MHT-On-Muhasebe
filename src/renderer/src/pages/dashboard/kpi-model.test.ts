import { describe, expect, it } from 'vitest'
import type { DashboardSummary, PeriodSales } from '@shared/schemas/dashboard'
import {
  cashSegments,
  kpiCards,
  openShareText,
  periodLabel,
  salesTrend,
  sharePercent
} from './kpi-model'

const month = (startDate: string, endDate: string, netSales: number): PeriodSales => ({
  startDate,
  endDate,
  netSales,
  grossSales: Math.round(netSales * 1.2),
  invoiceCount: netSales > 0 ? 1 : 0
})

const DEC = (n: number): PeriodSales => month('2026-12-01', '2026-12-31', n)
const NOV = (n: number): PeriodSales => month('2026-11-01', '2026-11-30', n)

const summary = (over: Partial<DashboardSummary> = {}): DashboardSummary => ({
  totalSales: 0,
  totalPurchases: 0,
  cashAssets: 0,
  cashByType: { cash: 0, bank: 0, pos: 0 },
  totalReceivable: 0,
  totalPayable: 0,
  period: DEC(0),
  previousPeriod: NOV(0),
  ...over
})

describe('periodLabel', () => {
  it('tam takvim ayı için ay adı ve yıl', () => {
    expect(periodLabel({ startDate: '2026-12-01', endDate: '2026-12-31' })).toBe('Aralık 2026')
    expect(periodLabel({ startDate: '2028-02-01', endDate: '2028-02-29' })).toBe('Şubat 2028')
  })

  it('ay sınırına oturmayan aralık için iki tarih', () => {
    expect(periodLabel({ startDate: '2026-12-01', endDate: '2026-12-15' })).toBe(
      '01.12.2026 – 15.12.2026'
    )
    expect(periodLabel({ startDate: '2026-11-01', endDate: '2026-12-31' })).toBe(
      '01.11.2026 – 31.12.2026'
    )
  })
})

describe('salesTrend', () => {
  it('artışta yüzde ve yön; çubuk önceki dönemi aşınca dolu', () => {
    expect(salesTrend(DEC(11_200), NOV(10_000))).toEqual({
      direction: 'up',
      percent: 100,
      text: 'Geçen aya göre %12 artış'
    })
  })

  it('düşüşte çubuk önceki döneme oranı gösterir', () => {
    expect(salesTrend(DEC(8_500), NOV(10_000))).toEqual({
      direction: 'down',
      percent: 85,
      text: 'Geçen aya göre %15 düşüş'
    })
  })

  it('değişim yoksa aynı', () => {
    expect(salesTrend(DEC(10_000), NOV(10_000))).toMatchObject({
      direction: 'same',
      text: 'Geçen ayla aynı'
    })
  })

  it('ay başından bugüne karşılaştırmada "geçen ayın aynı günleri" der', () => {
    const prev = month('2026-11-01', '2026-11-15', 10_000)
    expect(salesTrend(DEC(12_000), prev).text).toBe('Geçen ayın aynı günlerine göre %20 artış')
    expect(salesTrend(DEC(10_000), prev).text).toBe('Geçen ayın aynı günleriyle aynı')
  })

  it('ay olmayan dönemde "önceki döneme" der', () => {
    const p = month('2026-12-10', '2026-12-16', 5_000)
    const q = month('2026-12-03', '2026-12-09', 10_000)
    expect(salesTrend(p, q).text).toBe('Önceki döneme göre %50 düşüş')
  })

  it('önceki dönemde satış yoksa yüzde uydurmaz', () => {
    expect(salesTrend(DEC(5_000), NOV(0))).toEqual({
      direction: 'up',
      percent: 100,
      text: 'Önceki dönemde satış yoktu'
    })
    expect(salesTrend(DEC(0), NOV(0))).toEqual({
      direction: 'none',
      percent: 0,
      text: 'Bu dönemde ve önceki dönemde satış yok'
    })
  })

  it('bu dönemde satış yoksa %100 düşüş', () => {
    expect(salesTrend(DEC(0), NOV(10_000))).toEqual({
      direction: 'down',
      percent: 0,
      text: 'Geçen aya göre %100 düşüş'
    })
  })
})

describe('sharePercent', () => {
  it('payı yuvarlar; ikisi de sıfırsa 0', () => {
    expect(sharePercent(7_000, 3_000)).toBe(70)
    expect(sharePercent(1, 2)).toBe(33)
    expect(sharePercent(0, 0)).toBe(0)
    expect(sharePercent(5_000, 0)).toBe(100)
  })

  it('metin', () => {
    expect(openShareText(70)).toBe('Açık cari bakiyedeki payı %70')
  })
})

describe('cashSegments', () => {
  it('sıfır bakiyeli türü göstermez, payları artı bakiyelere göre hesaplar', () => {
    expect(cashSegments({ cash: 3_000, bank: 1_000, pos: 0 })).toEqual([
      { key: 'cash', label: 'Kasa', cents: 3_000, percent: 75 },
      { key: 'bank', label: 'Banka', cents: 1_000, percent: 25 }
    ])
  })

  it('eksi bakiyeli tür listede kalır ama çubukta yer almaz', () => {
    expect(cashSegments({ cash: 4_000, bank: -1_000, pos: 1_000 })).toEqual([
      { key: 'cash', label: 'Kasa', cents: 4_000, percent: 80 },
      { key: 'bank', label: 'Banka', cents: -1_000, percent: 0 },
      { key: 'pos', label: 'POS', cents: 1_000, percent: 20 }
    ])
  })

  it('hepsi sıfırsa boş', () => {
    expect(cashSegments({ cash: 0, bank: 0, pos: 0 })).toEqual([])
  })
})

describe('kpiCards', () => {
  it('FR-42 sırasıyla dört kart: ciro, kasa/banka, alacak, borç', () => {
    const cards = kpiCards(
      summary({
        cashAssets: 4_000,
        cashByType: { cash: 5_000, bank: -1_000, pos: 0 },
        totalReceivable: 12_000,
        totalPayable: 3_000,
        period: { ...DEC(10_000), grossSales: 12_000, invoiceCount: 2 }
      })
    )
    expect(cards.map((c) => [c.key, c.label, c.value])).toEqual([
      ['sales', 'Dönem cirosu · Aralık 2026', '100,00 ₺'],
      ['cash', 'Kasa/banka mevcudu', '40,00 ₺'],
      ['receivable', 'Toplam alacak', '120,00 ₺'],
      ['payable', 'Toplam borç', '30,00 ₺']
    ])
    expect(cards[0]?.hint).toBe('KDV hariç · KDV dahil 120,00 ₺ · 2 fatura')
  })

  it('veri yokken açıklamalar ne olmadığını söyler', () => {
    const hints = kpiCards(summary()).map((c) => c.hint)
    expect(hints).toEqual([
      'Bu dönemde onaylı satış faturası yok',
      'Hesaplarda bakiye yok',
      'Açık cari bakiyesi yok',
      'Açık cari bakiyesi yok'
    ])
  })
})
