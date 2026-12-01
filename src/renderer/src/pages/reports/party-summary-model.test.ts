import { describe, expect, it } from 'vitest'
import type { PartySummaryReport } from '@shared/schemas/party-summary'
import {
  DEFAULT_PARTY_FILTERS,
  PARTY_SUMMARY_LOAD_ERROR,
  balanceText,
  getRememberedPartyFilters,
  loadPartySummary,
  partySummaryRequest,
  partySummaryRows,
  partySummaryText,
  rememberPartyFilters
} from './party-summary-model'

const RANGE = { startDate: '2026-02-01', endDate: '2026-02-28' }
const zero = {
  opening: 0,
  debit: 0,
  credit: 0,
  closing: 0,
  sales: 0,
  salesCount: 0,
  purchases: 0,
  purchaseCount: 0,
  collections: 0,
  payments: 0
}
const report: PartySummaryReport = {
  ...RANGE,
  rows: [
    {
      ...zero,
      accountPartyId: 3,
      code: 'C3',
      name: 'İkisi',
      type: 'BOTH',
      isActive: false,
      opening: 1_000,
      closing: 1_500
    }
  ],
  totals: { ...zero, opening: 1_000, closing: 1_500 }
}

describe('cari özeti modeli', () => {
  it('istek: tüm cariler türü göndermez', () => {
    expect(partySummaryRequest(RANGE, DEFAULT_PARTY_FILTERS)).toEqual({ ...RANGE, status: 'all' })
    expect(partySummaryRequest(RANGE, { type: 'SUPPLIER', status: 'active' })).toEqual({
      ...RANGE,
      type: 'SUPPLIER',
      status: 'active'
    })
  })

  it('bakiye yönü metinle', () => {
    expect(balanceText(1_500)).toBe('15,00 ₺ (cari borçlu)')
    expect(balanceText(-200)).toBe('2,00 ₺ (biz borçluyuz)')
    expect(balanceText(0)).toBe('0,00 ₺')
  })

  it('tablo satırları kod, ad ve pasif işaretiyle; en altta toplam', () => {
    const rows = partySummaryRows(report)
    expect(rows.map((r) => [r.label, r.closing, r.isTotal])).toEqual([
      ['C3 · İkisi (pasif)', 1_500, false],
      ['Toplam', 1_500, true]
    ])
    expect(partySummaryRows({ ...report, rows: [] })).toEqual([])
  })

  it('başlık özeti', () => {
    expect(partySummaryText(report)).toBe('1 cari · dönem sonu net 15,00 ₺ (cari borçlu)')
  })

  it('yükleme: başarı, hata, özel durum', async () => {
    expect(
      await loadPartySummary(
        { getPartySummary: () => Promise.resolve({ ok: true as const, data: report }) },
        { ...RANGE, status: 'all' }
      )
    ).toEqual({ status: 'ready', report })
    expect(
      await loadPartySummary(
        {
          getPartySummary: () =>
            Promise.resolve({ ok: false as const, code: 'UNAUTHORIZED' as const, message: 'Yok' })
        },
        { ...RANGE, status: 'all' }
      )
    ).toEqual({ status: 'error', message: 'Yok' })
    expect(
      await loadPartySummary(
        { getPartySummary: () => Promise.reject(new Error('x')) },
        { ...RANGE, status: 'all' }
      )
    ).toEqual({ status: 'error', message: PARTY_SUMMARY_LOAD_ERROR })
  })

  it('süzgeç bellekte tutulur', () => {
    expect(getRememberedPartyFilters()).toEqual(DEFAULT_PARTY_FILTERS)
    rememberPartyFilters({ type: 'CUSTOMER', status: 'passive' })
    expect(getRememberedPartyFilters()).toEqual({ type: 'CUSTOMER', status: 'passive' })
    rememberPartyFilters(DEFAULT_PARTY_FILTERS)
  })
})
