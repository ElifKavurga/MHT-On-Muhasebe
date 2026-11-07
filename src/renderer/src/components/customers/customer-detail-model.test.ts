import { describe, expect, it } from 'vitest'
import type { AccountPartyDetail, OpenInvoice } from '@shared/schemas/account-movement'
import {
  DETAIL_LOAD_ERROR,
  OVERDUE_BADGE,
  balanceTag,
  contactDetailText,
  creditLimitExceeded,
  creditLimitText,
  isOverdue,
  loadPartyDetail,
  openTotals,
  paymentBadge,
  taxText
} from './customer-detail-model'

const detail: AccountPartyDetail = {
  party: {
    id: 1,
    code: 'CARI-0001',
    name: 'Örnek Ltd.',
    type: 'CUSTOMER',
    taxOffice: null,
    taxNumber: null,
    phone: null,
    email: null,
    address: null,
    paymentTermDays: 30,
    creditLimit: 0,
    alacakBakiye: 0,
    borcBakiye: 0,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z'
  },
  summary: { totalDebit: 0, totalCredit: 0, netBalance: 0 },
  recentMovements: [],
  openInvoices: []
}

const open = (over: Partial<OpenInvoice> = {}): OpenInvoice => ({
  id: 1,
  invoiceNumber: 'SF-1',
  type: 'SALES',
  issueDate: '2026-02-01',
  dueDate: '2026-03-01',
  grandTotal: 12_000,
  remainingAmount: 12_000,
  paymentStatus: 'UNPAID',
  ...over
})

describe('yükleme durumları', () => {
  it('başarılı yanıtta hazır durum döner (hareketsiz cari de hazırdır)', async () => {
    const state = await loadPartyDetail(
      { getDetail: () => Promise.resolve({ ok: true, data: detail }) },
      1
    )
    expect(state).toEqual({ status: 'ready', detail })
  })

  it('istekte cari kimliğini gönderir', async () => {
    let received: unknown
    await loadPartyDetail(
      {
        getDetail: (request) => {
          received = request
          return Promise.resolve({ ok: true, data: detail })
        }
      },
      7
    )
    expect(received).toEqual({ accountPartyId: 7 })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu döner', async () => {
    const state = await loadPartyDetail(
      {
        getDetail: () =>
          Promise.resolve({ ok: false, code: 'NOT_FOUND', message: 'Cari bulunamadı' })
      },
      1
    )
    expect(state).toEqual({ status: 'error', message: 'Cari bulunamadı' })
  })

  it('özel durumda sabit hata mesajı döner', async () => {
    const state = await loadPartyDetail({ getDetail: () => Promise.reject(new Error('x')) }, 1)
    expect(state).toEqual({ status: 'error', message: DETAIL_LOAD_ERROR })
  })
})

describe('net bakiye etiketi', () => {
  it('pozitif bakiye borç, negatif bakiye alacak yazar; renk ve metin birlikte', () => {
    expect(balanceTag(120_000)).toEqual({ text: '1.200,00 ₺ borç', color: 'processing' })
    expect(balanceTag(-30_000)).toEqual({ text: '300,00 ₺ alacak', color: 'warning' })
    expect(balanceTag(0)).toEqual({ text: 'Bakiye yok', color: 'default' })
  })

  it('borç ve alacak farklı renk taşır', () => {
    expect(balanceTag(1).color).not.toBe(balanceTag(-1).color)
  })
})

describe('kredi limiti', () => {
  it('limit 0 ise limitsizdir ve aşım olmaz', () => {
    expect(creditLimitText(0)).toBe('Limitsiz')
    expect(creditLimitExceeded(0, 9_999_999)).toBe(false)
  })

  it('net borç limiti aşınca uyarı verir, eşitte vermez', () => {
    expect(creditLimitText(100_000)).toBe('1.000,00 ₺')
    expect(creditLimitExceeded(100_000, 100_001)).toBe(true)
    expect(creditLimitExceeded(100_000, 100_000)).toBe(false)
    expect(creditLimitExceeded(100_000, -5_000)).toBe(false)
  })
})

describe('açık faturalar', () => {
  it('ödeme durumu rozeti renk ve metin taşır', () => {
    expect(paymentBadge(open())).toEqual({ text: 'Ödenmedi', color: 'default' })
    expect(paymentBadge(open({ paymentStatus: 'PARTIAL' }))).toEqual({
      text: 'Kısmi ödendi',
      color: 'gold'
    })
  })

  it('vadesi geçen açık fatura gecikmiştir; vade günü ve vadesiz fatura gecikmez', () => {
    expect(isOverdue(open({ dueDate: '2026-03-01' }), '2026-03-02')).toBe(true)
    expect(isOverdue(open({ dueDate: '2026-03-01' }), '2026-03-01')).toBe(false)
    expect(isOverdue(open({ dueDate: null }), '2030-01-01')).toBe(false)
    expect(OVERDUE_BADGE).toEqual({ text: 'Vadesi geçti', color: 'error' })
  })

  it('kalan toplamlar satış ve alışı ayrı toplar', () => {
    expect(
      openTotals([
        open({ remainingAmount: 5_000 }),
        open({ id: 2, remainingAmount: 2_000 }),
        open({ id: 3, type: 'PURCHASE', remainingAmount: 700 })
      ])
    ).toEqual({ sales: 7_000, purchase: 700 })
    expect(openTotals([])).toEqual({ sales: 0, purchase: 0 })
  })
})

describe('kart bilgisi metinleri', () => {
  it('vergi ve iletişim bilgisi birleşir, boşsa tire döner', () => {
    expect(taxText({ taxNumber: '1234567890', taxOffice: 'Kadıköy' })).toBe('1234567890 · Kadıköy')
    expect(taxText({ taxNumber: '1234567890', taxOffice: null })).toBe('1234567890')
    expect(taxText({ taxNumber: null, taxOffice: null })).toBe('—')
    expect(contactDetailText({ phone: '0532', email: 'a@b.com' })).toBe('0532 · a@b.com')
    expect(contactDetailText({ phone: null, email: null })).toBe('—')
  })
})
