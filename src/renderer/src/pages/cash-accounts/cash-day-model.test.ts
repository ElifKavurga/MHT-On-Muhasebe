import { describe, expect, it } from 'vitest'
import {
  type CashDayAccount,
  type CashDayMovement,
  type CashDayReport,
  emptyBreakdown
} from '@shared/schemas/cash-day'
import {
  ALL_ACCOUNTS,
  CASH_DAY_LOAD_ERROR,
  accountOptions,
  accountRows,
  breakdownRows,
  daySummaryText,
  getRememberedCashDay,
  loadCashDay,
  movementRows,
  rememberCashDay,
  toRequest
} from './cash-day-model'

/** S6-A5.3: gün sonu kasa raporu sekmesinin görünüm modeli. */

const account = (over: Partial<CashDayAccount>): CashDayAccount => ({
  accountId: 1,
  code: 'KSA-0001',
  name: 'Kasa',
  type: 'CASH',
  isActive: true,
  opening: 1_000,
  inflow: 500,
  outflow: 200,
  closing: 1_300,
  breakdown: { ...emptyBreakdown(), COLLECTION: 500, PAYMENT: 200 },
  movementCount: 2,
  ...over
})

const movement = (over: Partial<CashDayMovement>): CashDayMovement => ({
  id: 1,
  accountId: 1,
  accountName: 'Kasa',
  kind: 'COLLECTION',
  type: 'IN',
  amount: 500,
  accountPartyId: 4,
  partyName: 'Yılmaz',
  counterpartAccountName: null,
  description: null,
  runningBalance: 1_500,
  createdAt: '2026-11-20T11:05:00.000Z',
  ...over
})

function report(accounts: CashDayAccount[], movements: CashDayMovement[] = []): CashDayReport {
  const sum = (k: 'opening' | 'inflow' | 'outflow' | 'closing' | 'movementCount'): number =>
    accounts.reduce((s, a) => s + a[k], 0)
  const breakdown = emptyBreakdown()
  for (const a of accounts)
    for (const [k, v] of Object.entries(a.breakdown)) breakdown[k as keyof typeof breakdown] += v
  return {
    date: '2026-11-20',
    cashAccountId: null,
    accounts,
    totals: {
      opening: sum('opening'),
      inflow: sum('inflow'),
      outflow: sum('outflow'),
      closing: sum('closing'),
      movementCount: sum('movementCount'),
      breakdown
    },
    movements
  }
}

describe('yükleme', () => {
  it('başarı, sunucu hatası, kopan bağlantı', async () => {
    const r = report([account({})])
    const request = { date: '2026-11-20', cashAccountId: null }
    expect(
      await loadCashDay({ getCashDay: () => Promise.resolve({ ok: true, data: r }) }, request)
    ).toEqual({ status: 'ready', report: r })
    expect(
      await loadCashDay(
        {
          getCashDay: () =>
            Promise.resolve({ ok: false, code: 'NOT_FOUND', message: 'Hesap bulunamadı' })
        },
        request
      )
    ).toEqual({ status: 'error', message: 'Hesap bulunamadı' })
    expect(
      await loadCashDay({ getCashDay: () => Promise.reject(new Error('x')) }, request)
    ).toEqual({ status: 'error', message: CASH_DAY_LOAD_ERROR })
  })
})

describe('seçim', () => {
  it('"Tüm hesaplar" istekte null; tarih yoksa bugün', () => {
    expect(toRequest({ date: null, accountId: ALL_ACCOUNTS }, '2026-12-01')).toEqual({
      date: '2026-12-01',
      cashAccountId: null
    })
    expect(toRequest({ date: '2026-11-20', accountId: 3 }, '2026-12-01')).toEqual({
      date: '2026-11-20',
      cashAccountId: 3
    })
  })

  it('hesap seçenekleri: önce tüm hesaplar, pasif işaretli', () => {
    expect(
      accountOptions([
        { id: 1, name: 'Kasa', isActive: true },
        { id: 2, name: 'Eski banka', isActive: false }
      ])
    ).toEqual([
      { value: 0, label: 'Tüm hesaplar' },
      { value: 1, label: 'Kasa' },
      { value: 2, label: 'Eski banka (pasif)' }
    ])
  })

  it('seçim bellekte kalır', () => {
    expect(getRememberedCashDay()).toEqual({ date: null, accountId: ALL_ACCOUNTS })
    rememberCashDay({ date: '2026-11-20', accountId: 2 })
    expect(getRememberedCashDay()).toEqual({ date: '2026-11-20', accountId: 2 })
    rememberCashDay({ date: null, accountId: ALL_ACCOUNTS })
  })
})

describe('tablolar', () => {
  it('hesap satırları kod ve pasif işaretiyle; birden fazla hesapta toplam satırı', () => {
    const rows = accountRows(
      report([account({}), account({ accountId: 2, code: null, name: 'Banka', isActive: false })])
    )
    expect(rows.map((r) => [r.name, r.closing, r.isTotal])).toEqual([
      ['KSA-0001 · Kasa', 1_300, false],
      ['Banka (pasif)', 1_300, false],
      ['Toplam', 2_600, true]
    ])
    expect(accountRows(report([account({})]))).toHaveLength(1)
  })

  it('tür kırılımı yalnızca tutarı olan türler, girişler önce', () => {
    const r = report([
      account({
        breakdown: { ...emptyBreakdown(), PAYMENT: 200, TRANSFER_IN: 50, COLLECTION: 500 }
      })
    ])
    expect(breakdownRows(r).map((b) => [b.label, b.direction, b.amount])).toEqual([
      ['Tahsilat', 'in', 500],
      ['Virman girişi', 'in', 50],
      ['Ödeme', 'out', 200]
    ])
  })

  it('hareket satırı: Türkiye saati, tür adı, cari veya karşı hesap', () => {
    const rows = movementRows(
      report(
        [account({})],
        [
          movement({}),
          movement({
            id: 2,
            kind: 'TRANSFER_OUT',
            type: 'OUT',
            partyName: null,
            accountPartyId: null,
            counterpartAccountName: 'Banka'
          }),
          movement({ id: 3, kind: 'OTHER_IN', partyName: null, accountPartyId: null })
        ]
      )
    )
    expect(rows.map((r) => [r.time, r.kindLabel, r.counterparty])).toEqual([
      ['14:05', 'Tahsilat', 'Yılmaz'],
      ['14:05', 'Virman çıkışı', 'Giden: Banka'],
      ['14:05', 'Diğer giriş', '']
    ])
  })

  it('özet metni', () => {
    expect(daySummaryText(report([account({})]))).toBe(
      '20.11.2026 · gün başı 10,00 ₺ · giriş 5,00 ₺ · çıkış 2,00 ₺ · gün sonu 13,00 ₺'
    )
  })
})
