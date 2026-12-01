import { describe, expect, it } from 'vitest'
import type { AgingReport, AgingSideReport } from '@shared/schemas/aging'
import {
  AGING_LOAD_ERROR,
  agingSummaryText,
  agingTableRows,
  getRememberedAging,
  loadAging,
  overdueAmount,
  overdueStatus,
  rememberAging
} from './aging-model'

const buckets = { current: 100, d1_30: 200, d31_60: 0, d61_90: 0, d90plus: 300 }
const side: AgingSideReport = {
  rows: [
    {
      accountPartyId: 7,
      code: 'C7',
      name: 'Yılmaz',
      isActive: false,
      buckets,
      advance: 50,
      total: 550,
      openInvoiceCount: 3,
      maxDaysOverdue: 120
    }
  ],
  totals: { ...buckets, advance: 50, total: 550 }
}
const empty: AgingSideReport = {
  rows: [],
  totals: { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, advance: 0, total: 0 }
}

describe('yaşlandırma tablosu', () => {
  it('cari satırları kod, ad ve pasif işaretiyle; en altta toplam', () => {
    const rows = agingTableRows(side)
    expect(rows.map((r) => [r.name, r.accountPartyId, r.total, r.isTotal])).toEqual([
      ['C7 · Yılmaz (pasif)', 7, 550, false],
      ['Toplam', null, 550, true]
    ])
    expect(rows[1]?.buckets).toEqual(buckets)
  })

  it('boş tarafta toplam satırı yok', () => {
    expect(agingTableRows(empty)).toEqual([])
  })

  it('vadesi geçmiş tutar 1 gün ve üzeri dilimlerdir', () => {
    expect(overdueAmount(buckets)).toBe(500)
  })

  it('gecikme durumu metinle', () => {
    expect(overdueStatus(45)).toEqual({ tone: 'overdue', text: '45 gün gecikti' })
    expect(overdueStatus(0)).toEqual({ tone: 'onTime', text: 'Vadesinde' })
    expect(overdueStatus(-3)).toEqual({ tone: 'onTime', text: 'Vadesinde' })
    expect(overdueStatus(null)).toEqual({ tone: 'none', text: 'Açık fatura yok' })
  })

  it('özet metni taraf, vadesi geçmiş ve avansı söyler', () => {
    expect(agingSummaryText('receivable', side)).toBe(
      'Toplam alacak 5,50 ₺ · vadesi geçmiş 5,00 ₺ (1 cari) · avans 0,50 ₺'
    )
    expect(agingSummaryText('payable', empty)).toBe('Toplam borç 0,00 ₺ · vadesi geçmiş yok')
  })
})

describe('yükleme ve seçim', () => {
  const report: AgingReport = { asOfDate: '2026-12-01', receivable: side, payable: empty }

  it('başarılı, başarısız ve özel durum', async () => {
    let asked = ''
    const ok = await loadAging(
      {
        getAging: (r) => {
          asked = r.asOfDate
          return Promise.resolve({ ok: true as const, data: report })
        }
      },
      '2026-12-01'
    )
    expect(ok).toEqual({ status: 'ready', report })
    expect(asked).toBe('2026-12-01')
    expect(
      await loadAging(
        {
          getAging: () =>
            Promise.resolve({
              ok: false as const,
              code: 'UNAUTHORIZED' as const,
              message: 'Oturum yok'
            })
        },
        '2026-12-01'
      )
    ).toEqual({ status: 'error', message: 'Oturum yok' })
    expect(
      await loadAging({ getAging: () => Promise.reject(new Error('x')) }, '2026-12-01')
    ).toEqual({
      status: 'error',
      message: AGING_LOAD_ERROR
    })
  })

  it('seçim bellekte tutulur; varsayılan alacaklar ve bugün', () => {
    expect(getRememberedAging()).toEqual({ side: 'receivable', asOfDate: null })
    rememberAging({ side: 'payable', asOfDate: '2026-11-30' })
    expect(getRememberedAging()).toEqual({ side: 'payable', asOfDate: '2026-11-30' })
    rememberAging({ side: 'receivable', asOfDate: null })
  })
})
