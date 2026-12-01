import { describe, expect, it } from 'vitest'
import type { ProfitLossReport } from '@shared/schemas/report'
import {
  CUSTOM_RANGE_REQUIRED,
  CUSTOM_RANGE_REVERSED,
  DEFAULT_SELECTION,
  LOAD_ERROR_MESSAGE,
  PERIOD_OPTIONS,
  cashBalance,
  customRange,
  displayDateToIso,
  getRememberedSelection,
  loadProfitLoss,
  presetRange,
  profitTone,
  rangeLabel,
  rememberSelection,
  resolveSelection,
  todayInTurkey,
  vatLabel
} from './reports-model'

const RANGE = { startDate: '2026-01-01', endDate: '2026-12-31' }

const report = (over: Partial<ProfitLossReport> = {}): ProfitLossReport => ({
  ...RANGE,
  totalSales: 0,
  totalPurchases: 0,
  totalVatCollected: 0,
  totalVatPaid: 0,
  netVatPosition: 0,
  totalCollections: 0,
  totalPayments: 0,
  grossProfit: 0,
  invoiceCount: 0,
  cashMovementCount: 0,
  ...over
})

describe('hazır dönemler', () => {
  it('bu ay ayın ilk ve son günüdür; artık yıl', () => {
    expect(presetRange('month', '2026-02-15')).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28'
    })
    expect(presetRange('month', '2028-02-10').endDate).toBe('2028-02-29')
    expect(presetRange('month', '2026-12-31')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    })
  })

  it('geçen ay önceki takvim ayıdır; ocakta önceki yılın aralığı', () => {
    expect(presetRange('lastMonth', '2026-03-31')).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28'
    })
    expect(presetRange('lastMonth', '2027-01-05')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    })
  })

  it('bu yıl 1 Ocak - 31 Aralıktır', () => {
    expect(presetRange('year', '2026-06-03')).toEqual(RANGE)
  })

  it('bugün Türkiye saatine göredir', () => {
    // 31 Aralık 21:30 UTC = 1 Ocak 00:30 Türkiye saati.
    expect(todayInTurkey(new Date('2026-12-31T21:30:00Z'))).toBe('2027-01-01')
    expect(todayInTurkey(new Date('2026-12-31T20:30:00Z'))).toBe('2026-12-31')
  })

  it('her seçenek için bir etiket vardır', () => {
    expect(PERIOD_OPTIONS.map((o) => o.label)).toEqual([
      'Bu ay',
      'Geçen ay',
      'Bu yıl',
      'Özel aralık'
    ])
  })
})

describe('seçim', () => {
  it('hazır dönem bugüne göre çözülür', () => {
    expect(resolveSelection({ ...DEFAULT_SELECTION, period: 'lastMonth' }, '2026-12-15')).toEqual({
      ok: true,
      range: { startDate: '2026-11-01', endDate: '2026-11-30' }
    })
  })

  it('özel aralık eksik veya tersse mesaj döner', () => {
    const custom = (from: string, to: string) =>
      resolveSelection({ period: 'custom', custom: { from, to } }, '2026-12-15')
    expect(custom('', '')).toEqual({ ok: false, message: CUSTOM_RANGE_REQUIRED })
    expect(custom('10.12.2026', '01.12.2026')).toEqual({
      ok: false,
      message: CUSTOM_RANGE_REVERSED
    })
    expect(custom('01.12.2026', '10.12.2026')).toEqual({
      ok: true,
      range: { startDate: '2026-12-01', endDate: '2026-12-10' }
    })
  })

  it('seçim bellekte tutulur, varsayılan bu ay', () => {
    expect(getRememberedSelection()).toEqual(DEFAULT_SELECTION)
    const next = { period: 'year' as const, custom: { from: '', to: '' } }
    rememberSelection(next)
    expect(getRememberedSelection()).toBe(next)
    rememberSelection(DEFAULT_SELECTION)
  })

  it('aralık etiketi', () => {
    expect(rangeLabel({ startDate: '2026-12-01', endDate: '2026-12-31' })).toBe(
      '01.12.2026 – 31.12.2026'
    )
  })
})

describe('özel aralık', () => {
  it('GG.AA.YYYY biçimini çevirir, geçersiz günü reddeder', () => {
    expect(displayDateToIso('05.03.2026')).toBe('2026-03-05')
    expect(displayDateToIso('31.02.2026')).toBeNull()
    expect(displayDateToIso('')).toBeNull()
  })

  it('geçerli aralığı isteğe çevirir', () => {
    expect(customRange('01.02.2026', '28.02.2026')).toEqual({
      ok: true,
      range: { startDate: '2026-02-01', endDate: '2026-02-28' }
    })
  })

  it('eksik ve ters aralıkta ne yapılacağını söyleyen mesaj verir', () => {
    expect(customRange('', '28.02.2026')).toEqual({ ok: false, message: CUSTOM_RANGE_REQUIRED })
    expect(customRange('28.02.2026', '01.02.2026')).toEqual({
      ok: false,
      message: CUSTOM_RANGE_REVERSED
    })
  })
})

describe('rapor yükleme', () => {
  it('veri varsa hazır durum döner', async () => {
    const data = report({ invoiceCount: 1, totalSales: 100 })
    const state = await loadProfitLoss(
      { getProfitLoss: () => Promise.resolve({ ok: true, data }) },
      RANGE
    )
    expect(state).toEqual({ status: 'ready', report: data })
  })

  it('yalnızca nakit hareketi varsa da hazırdır', async () => {
    const data = report({ cashMovementCount: 1 })
    const state = await loadProfitLoss(
      { getProfitLoss: () => Promise.resolve({ ok: true, data }) },
      RANGE
    )
    expect(state.status).toBe('ready')
  })

  it('kayıt yoksa boş durum döner', async () => {
    const state = await loadProfitLoss(
      { getProfitLoss: () => Promise.resolve({ ok: true, data: report() }) },
      RANGE
    )
    expect(state).toEqual({ status: 'empty' })
  })

  it('başarısız yanıt ve özel durum hata durumudur', async () => {
    const failed = await loadProfitLoss(
      {
        getProfitLoss: () =>
          Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum bulunamadı' })
      },
      RANGE
    )
    expect(failed).toEqual({ status: 'error', message: 'Oturum bulunamadı' })
    const thrown = await loadProfitLoss(
      { getProfitLoss: () => Promise.reject(new Error('x')) },
      RANGE
    )
    expect(thrown).toEqual({ status: 'error', message: LOAD_ERROR_MESSAGE })
  })
})

describe('gösterim kuralları', () => {
  it('kar, zarar ve başa baş ayrılır', () => {
    expect(profitTone(1)).toBe('profit')
    expect(profitTone(-1)).toBe('loss')
    expect(profitTone(0)).toBe('neutral')
  })

  it('KDV pozisyonu yazıyla belirtilir', () => {
    expect(vatLabel(5)).toBe('Ödenecek KDV')
    expect(vatLabel(-5)).toBe('Devreden KDV')
    expect(vatLabel(0)).toBe('KDV farkı yok')
  })

  it('tahsilat ödeme farkı işaretlidir', () => {
    expect(cashBalance({ totalCollections: 500, totalPayments: 800 })).toBe(-300)
  })
})
