import { describe, expect, it, vi } from 'vitest'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import {
  detailTitle,
  discountBreakdown,
  loadInvoiceDetail,
  orDash,
  vatBreakdown
} from './invoice-detail-model'

type Item = InvoiceDetail['items'][number]
const item = (patch: Partial<Item>): Item => ({
  id: 1,
  invoiceId: 1,
  productId: 1,
  productName: 'Kalem',
  quantity: 1,
  unitPrice: 10_000,
  vatRate: 20,
  discountAmount: 0,
  vatAmount: 2_000,
  lineTotal: 12_000,
  sourceItemId: null,
  returnedQuantity: 0,
  ...patch
})

describe('vatBreakdown', () => {
  it('oran bazında matrah ve KDV toplar, oranları sıralar', () => {
    const rows = vatBreakdown([
      item({ id: 1, vatRate: 20, vatAmount: 2_000, lineTotal: 12_000 }),
      item({ id: 2, vatRate: 10, vatAmount: 505, lineTotal: 5_555 }),
      item({ id: 3, vatRate: 20, vatAmount: 400, lineTotal: 2_400 })
    ])
    expect(rows).toEqual([
      { rate: 10, base: 5_050, vat: 505 },
      { rate: 20, base: 12_000, vat: 2_400 }
    ])
  })

  it('kalem yoksa boş döner; %0 oran da görünür', () => {
    expect(vatBreakdown([])).toEqual([])
    expect(vatBreakdown([item({ vatRate: 0, vatAmount: 0, lineTotal: 500 })])).toEqual([
      { rate: 0, base: 500, vat: 0 }
    ])
  })
})

describe('gösterim yardımcıları', () => {
  it('başlık ve boş değer metni', () => {
    expect(detailTitle({ invoiceNumber: 'SAT-2026-0001' })).toBe('Fatura SAT-2026-0001')
    expect(detailTitle({ invoiceNumber: null })).toBe('Fatura numarasız')
    expect(orDash(null)).toBe('—')
    expect(orDash('')).toBe('—')
    expect(orDash('not')).toBe('not')
  })
})

describe('loadInvoiceDetail', () => {
  it('başarıda faturayı döner ve kimliği iletir', async () => {
    const invoice = { id: 4 } as unknown as InvoiceDetail
    const getById = vi.fn().mockResolvedValue({ ok: true, data: invoice })
    expect(await loadInvoiceDetail({ getById }, 4)).toEqual({ ok: true, invoice })
    expect(getById).toHaveBeenCalledWith({ id: 4 })
  })

  it('sunucu hatasında mesajı, özel durumda genel mesajı döner', async () => {
    const failed = vi.fn().mockResolvedValue({ ok: false, message: 'Fatura bulunamadı.' })
    expect(await loadInvoiceDetail({ getById: failed }, 1)).toEqual({
      ok: false,
      message: 'Fatura bulunamadı.'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadInvoiceDetail({ getById: thrown }, 1)).toEqual({
      ok: false,
      message: 'Fatura ayrıntısı yüklenemedi. Tekrar deneyin.'
    })
  })
})

describe('discountBreakdown', () => {
  it('kalem ve genel iskontoyu ayırır, iskontosuz tutarı geri kurar', () => {
    const d = discountBreakdown({
      items: [item({ discountAmount: 500 }), item({ id: 2, discountAmount: 250 })],
      subtotal: 9_250,
      discountTotal: 1_000
    })
    expect(d).toEqual({ gross: 11_000, itemDiscount: 750, generalDiscount: 1_000, total: 1_750 })
  })

  it('iskonto yoksa sıfır', () => {
    expect(discountBreakdown({ items: [item({})], subtotal: 10_000, discountTotal: 0 })).toEqual({
      gross: 10_000,
      itemDiscount: 0,
      generalDiscount: 0,
      total: 0
    })
  })
})
