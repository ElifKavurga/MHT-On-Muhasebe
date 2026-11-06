import { describe, expect, it, vi } from 'vitest'
import { amountText, balanceText, loadStatement, statementInvoice } from './statement-model'

describe('gösterim', () => {
  it('sıfır tutar tire, diğerleri TL biçimi', () => {
    expect(amountText(0)).toBe('—')
    expect(amountText(123_450)).toBe('1.234,50 ₺')
  })

  it('yürüyen bakiye borç veya alacak olarak yazılır', () => {
    expect(balanceText(120_000)).toBe('1.200,00 ₺ borç')
    expect(balanceText(-30_000)).toBe('300,00 ₺ alacak')
    expect(balanceText(0)).toBe('0,00 ₺')
  })

  it('fatura yoksa tire', () => {
    expect(statementInvoice({ invoiceNumber: 'SAT-2026-0001' })).toBe('SAT-2026-0001')
    expect(statementInvoice({ invoiceNumber: null })).toBe('—')
  })
})

describe('loadStatement', () => {
  it('cari kimliği ve sayfayı iletir', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [{ id: 1 }], total: 1, page: 1, pageSize: 20 }
    })
    expect(await loadStatement({ list }, 4, 1)).toMatchObject({ status: 'ready', total: 1 })
    expect(list).toHaveBeenCalledWith({ accountPartyId: 4, page: 1, pageSize: 20 })
  })

  it('boş, sunucu hatası ve özel durum', async () => {
    const empty = vi
      .fn()
      .mockResolvedValue({ ok: true, data: { items: [], total: 0, page: 1, pageSize: 20 } })
    expect(await loadStatement({ list: empty }, 1, 1)).toEqual({ status: 'empty' })
    const failed = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Hata var' })
    expect(await loadStatement({ list: failed }, 1, 1)).toEqual({
      status: 'error',
      message: 'Hata var'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadStatement({ list: thrown }, 1, 1)).toEqual({
      status: 'error',
      message: 'Cari hareketleri yüklenemedi'
    })
  })
})
