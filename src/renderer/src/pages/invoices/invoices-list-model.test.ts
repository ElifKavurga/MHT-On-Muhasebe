import { describe, expect, it, vi } from 'vitest'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import {
  INITIAL_FILTERS,
  STATUS_TAG,
  TYPE_TAG,
  canCancel,
  canEditDraft,
  cancelInvoice,
  displayDateToIso,
  formatIsoDate,
  hasActiveFilters,
  invoiceNumberText,
  loadInvoices,
  remainingText,
  rowActions,
  toListRequest,
  withFilterChange
} from './invoices-list-model'

const invoice = (patch: Partial<InvoiceListItem> = {}): InvoiceListItem => ({
  id: 1,
  invoiceNumber: 'SAT-2026-0001',
  isReturn: false,
  sourceInvoiceId: null,
  sourceInvoiceNumber: null,
  returnedAmount: 0,
  type: 'SALES',
  accountPartyId: 1,
  accountPartyName: 'Müşteri A',
  issueDate: '2026-11-06',
  dueDate: null,
  subtotal: 10_000,
  vatTotal: 2_000,
  discountTotal: 0,
  grandTotal: 12_000,
  remainingAmount: 12_000,
  status: 'ISSUED',
  description: null,
  isActive: true,
  createdAt: '2026-11-06T00:00:00.000Z',
  updatedAt: '2026-11-06T00:00:00.000Z',
  ...patch
})

describe('toListRequest', () => {
  it('varsayılan süzgeç yalnızca sayfalamayı gönderir', () => {
    expect(toListRequest(INITIAL_FILTERS)).toEqual({ page: 1, pageSize: 50 })
  })

  it('aramayı kırpar, boşsa göndermez', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, search: '  SAT ' })).toMatchObject({ search: 'SAT' })
    expect(toListRequest({ ...INITIAL_FILTERS, search: '  ' })).not.toHaveProperty('search')
  })

  it('tür, durum ve tarih aralığını iletir; "Tümü" göndermez', () => {
    expect(
      toListRequest({
        ...INITIAL_FILTERS,
        type: 'PURCHASE',
        status: 'CANCELLED',
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        page: 2,
        pageSize: 25
      })
    ).toEqual({
      type: 'PURCHASE',
      status: 'CANCELLED',
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      page: 2,
      pageSize: 25
    })
  })
})

describe('withFilterChange / hasActiveFilters', () => {
  it('süzgeç değişince sayfa 1 e döner', () => {
    expect(withFilterChange({ ...INITIAL_FILTERS, page: 4 }, { type: 'SALES' })).toMatchObject({
      type: 'SALES',
      page: 1
    })
  })

  it('varsayılan süzgeçte false, herhangi biri değişince true', () => {
    expect(hasActiveFilters(INITIAL_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, search: 'a' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, type: 'SALES' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, status: 'DRAFT' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, dateFrom: '2026-01-01' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, dateTo: '2026-01-01' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, page: 3 })).toBe(false)
  })
})

describe('tarih yardımcıları', () => {
  it('GG.AA.YYYY metnini ISO tarihe çevirir; boş ve geçersiz null olur', () => {
    expect(displayDateToIso('06.11.2026')).toBe('2026-11-06')
    expect(displayDateToIso('')).toBeNull()
    expect(displayDateToIso('30.02.2026')).toBeNull()
    expect(displayDateToIso('2026-11-06')).toBeNull()
  })

  it('ISO tarihi GG.AA.YYYY gösterir', () => {
    expect(formatIsoDate('2026-11-06')).toBe('06.11.2026')
    expect(formatIsoDate('bilinmiyor')).toBe('bilinmiyor')
  })
})

describe('etiketler', () => {
  it('tür ve durum için metin + renk vardır', () => {
    expect(TYPE_TAG.SALES).toEqual({ text: 'Satış', color: 'blue' })
    expect(TYPE_TAG.PURCHASE).toEqual({ text: 'Alış', color: 'purple' })
    expect(STATUS_TAG.ISSUED.color).toBe('success')
    expect(STATUS_TAG.DRAFT.color).toBe('warning')
    expect(STATUS_TAG.CANCELLED.color).toBe('error')
    for (const tag of Object.values(STATUS_TAG)) expect(tag.text).not.toBe('')
  })

  it('numarasız fatura için yedek metin gösterilir', () => {
    expect(invoiceNumberText(invoice())).toBe('SAT-2026-0001')
    expect(invoiceNumberText(invoice({ invoiceNumber: null }))).toBe('Numarasız')
  })
})

describe('loadInvoices', () => {
  const filters = INITIAL_FILTERS

  it('kayıt varsa ready', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [invoice()], total: 1, page: 1, pageSize: 50 }
    })
    expect(await loadInvoices({ list }, filters)).toEqual({
      status: 'ready',
      items: [invoice()],
      total: 1
    })
    expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 50 })
  })

  it('kayıt yoksa empty; süzgeç varsa hasFilters true', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: true, data: { items: [], total: 0, page: 1, pageSize: 50 } })
    expect(await loadInvoices({ list }, filters)).toEqual({ status: 'empty', hasFilters: false })
    expect(await loadInvoices({ list }, { ...filters, type: 'SALES' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
  })

  it('başarısız yanıtta sunucu mesajıyla error', async () => {
    const list = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Oturum kapalı' })
    expect(await loadInvoices({ list }, filters)).toEqual({
      status: 'error',
      message: 'Oturum kapalı'
    })
  })

  it('özel durumda genel hata mesajı verir', async () => {
    const list = vi.fn().mockRejectedValue(new Error('ayrıntı sızmamalı'))
    expect(await loadInvoices({ list }, filters)).toEqual({
      status: 'error',
      message: 'Faturalar yüklenemedi'
    })
  })
})

describe('iptal', () => {
  it('yalnızca iptal edilmemiş faturalar iptal edilebilir', () => {
    expect(canCancel(invoice({ status: 'ISSUED' }))).toBe(true)
    expect(canCancel(invoice({ status: 'DRAFT' }))).toBe(true)
    expect(canCancel(invoice({ status: 'CANCELLED' }))).toBe(false)
  })

  it('başarıda bildirim metni döner ve kimliği iletir', async () => {
    const cancel = vi.fn().mockResolvedValue({ ok: true, data: {} })
    expect(await cancelInvoice({ cancel }, invoice({ id: 7 }))).toEqual({
      ok: true,
      notice: 'SAT-2026-0001 numaralı fatura iptal edildi'
    })
    expect(cancel).toHaveBeenCalledWith({ id: 7 })
  })

  it('sunucu hatasında mesajı, özel durumda genel mesajı döner', async () => {
    const failed = vi.fn().mockResolvedValue({
      ok: false,
      code: 'BUSINESS_RULE',
      message: 'Bu fatura zaten iptal edilmiş.'
    })
    expect(await cancelInvoice({ cancel: failed }, invoice())).toEqual({
      ok: false,
      message: 'Bu fatura zaten iptal edilmiş.'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await cancelInvoice({ cancel: thrown }, invoice())).toEqual({
      ok: false,
      message: 'Fatura iptal edilemedi. Tekrar deneyin.'
    })
  })
})

describe('canEditDraft', () => {
  it('yalnızca taslak düzenlenebilir', () => {
    expect(canEditDraft(invoice({ status: 'DRAFT' }))).toBe(true)
    expect(canEditDraft(invoice({ status: 'ISSUED' }))).toBe(false)
    expect(canEditDraft(invoice({ status: 'CANCELLED' }))).toBe(false)
  })
})

describe('durum rozetleri', () => {
  it('onaylı yeşil, taslak turuncu, iptal kırmızı; metinler Türkçe', () => {
    expect(STATUS_TAG.ISSUED).toEqual({ text: 'Onaylandı', color: 'success' })
    expect(STATUS_TAG.DRAFT).toEqual({ text: 'Taslak', color: 'warning' })
    expect(STATUS_TAG.CANCELLED).toEqual({ text: 'İptal', color: 'error' })
  })
})

describe('rowActions', () => {
  it('taslakta düzenle, yazdır ve iptal; detay yok', () => {
    expect(rowActions(invoice({ status: 'DRAFT' }))).toEqual(['edit', 'print', 'cancel'])
  })
  it('onaylıda detay, yazdır ve iptal', () => {
    expect(rowActions(invoice({ status: 'ISSUED' }))).toEqual(['detail', 'print', 'cancel'])
  })
  it('iptal edilmişte detay ve yazdır; iptal düğmesi yok', () => {
    expect(rowActions(invoice({ status: 'CANCELLED' }))).toEqual(['detail', 'print'])
  })
})

describe('remainingText', () => {
  it('onaylı faturada kalan tutarı TL olarak gösterir; sıfır da gösterilir', () => {
    expect(remainingText(invoice({ status: 'ISSUED', remainingAmount: 5_000 }))).toBe('50,00 ₺')
    expect(remainingText(invoice({ status: 'ISSUED', remainingAmount: 0 }))).toBe('0,00 ₺')
  })
  it('taslak, iptal ve bilinmeyen kalanda tire gösterir', () => {
    expect(remainingText(invoice({ status: 'DRAFT', remainingAmount: null }))).toBe('—')
    expect(remainingText(invoice({ status: 'CANCELLED', remainingAmount: 100 }))).toBe('—')
    expect(remainingText(invoice({ status: 'ISSUED', remainingAmount: null }))).toBe('—')
  })
})
