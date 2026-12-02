import { describe, expect, it } from 'vitest'
import type { PeriodReport } from '@shared/schemas/report'
import {
  CUSTOM_RANGE_REQUIRED,
  CUSTOM_RANGE_REVERSED,
  DEFAULT_SELECTION,
  LOAD_ERROR_MESSAGE,
  PERIOD_OPTIONS,
  cashNet,
  cashRows,
  invoiceSideRows,
  customRange,
  displayDateToIso,
  getRememberedSelection,
  loadPeriodReport,
  marginText,
  presetRange,
  profitTone,
  rangeLabel,
  rememberSelection,
  resolveSelection,
  todayInTurkey,
  vatLabel
} from './reports-model'

const RANGE = { startDate: '2026-01-01', endDate: '2026-12-31' }

const side = { net: 0, vat: 0, gross: 0, invoiceCount: 0 }
const report = (over: Partial<PeriodReport> = {}): PeriodReport => ({
  ...RANGE,
  income: side,
  expense: side,
  other: { income: 0, expense: 0, incomeCount: 0, expenseCount: 0 },
  profit: 0,
  grossProfit: { salesNet: 0, cost: 0, profit: 0, unknownNet: 0 },
  vat: { collected: 0, paid: 0, net: 0 },
  cash: { opening: 0, openingEntries: 0, inflow: 0, outflow: 0, closing: 0, accounts: [] },
  isEmpty: true,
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
    const data = report({ isEmpty: false, income: { ...side, net: 100, invoiceCount: 1 } })
    const state = await loadPeriodReport(
      { getPeriod: () => Promise.resolve({ ok: true, data }) },
      RANGE
    )
    expect(state).toEqual({ status: 'ready', report: data })
  })

  it('sunucu boş derse boş durum döner', async () => {
    const state = await loadPeriodReport(
      { getPeriod: () => Promise.resolve({ ok: true, data: report() }) },
      RANGE
    )
    expect(state).toEqual({ status: 'empty' })
  })

  it('başarısız yanıt ve özel durum hata durumudur', async () => {
    const failed = await loadPeriodReport(
      {
        getPeriod: () =>
          Promise.resolve({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum bulunamadı' })
      },
      RANGE
    )
    expect(failed).toEqual({ status: 'error', message: 'Oturum bulunamadı' })
    const thrown = await loadPeriodReport(
      { getPeriod: () => Promise.reject(new Error('x')) },
      RANGE
    )
    expect(thrown).toEqual({ status: 'error', message: LOAD_ERROR_MESSAGE })
  })
})

describe('tablolar', () => {
  const data = report({
    isEmpty: false,
    income: { net: 10_000, vat: 2_000, gross: 12_000, invoiceCount: 2 },
    expense: { net: 4_000, vat: 800, gross: 4_800, invoiceCount: 1 },
    cash: {
      opening: 1_000,
      openingEntries: 300,
      inflow: 500,
      outflow: 200,
      closing: 1_600,
      accounts: [
        {
          accountId: 1,
          name: 'Kasa',
          type: 'CASH',
          isActive: true,
          opening: 1_000,
          openingEntries: 0,
          inflow: 500,
          outflow: 200,
          transferIn: 0,
          transferOut: 100,
          closing: 1_200
        },
        {
          accountId: 2,
          name: 'Eski banka',
          type: 'BANK',
          isActive: false,
          opening: 0,
          openingEntries: 300,
          inflow: 0,
          outflow: 0,
          transferIn: 100,
          transferOut: 0,
          closing: 400
        }
      ]
    }
  })

  it('gelir ve gider satırları', () => {
    expect(invoiceSideRows(data).map((r) => [r.label, r.net, r.gross, r.invoiceCount])).toEqual([
      ['Gelir (satış faturaları)', 10_000, 12_000, 2],
      ['Gider (alış faturaları)', 4_000, 4_800, 1],
      ['Gelir (fatura dışı)', 0, 0, 0],
      ['Gider (fatura dışı)', 0, 0, 0]
    ])
  })

  it('nakit satırları: hesaplar, pasif işareti, net virman; en altta toplam (virman 0)', () => {
    const rows = cashRows(data)
    expect(rows.map((r) => [r.name, r.typeLabel, r.transferNet, r.closing, r.isTotal])).toEqual([
      ['Kasa', 'Kasa', -100, 1_200, false],
      ['Eski banka (pasif)', 'Banka', 100, 400, false],
      ['Toplam', '', 0, 1_600, true]
    ])
    expect(cashNet(data)).toBe(300)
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
})

describe('marginText', () => {
  it('kâr / net satış, bir ondalık; satış yoksa tire', () => {
    expect(marginText(3_400, 4_000)).toBe('%85,0')
    expect(marginText(1, 3)).toBe('%33,3')
    expect(marginText(-500, 1_000)).toBe('%-50,0')
    expect(marginText(0, 0)).toBe('–')
  })
})
