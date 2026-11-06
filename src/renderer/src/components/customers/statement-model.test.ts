import { describe, expect, it, vi } from 'vitest'
import { loadStatement, statementAmounts } from './statement-model'

describe('statementAmounts', () => {
  it('satış borç, alış alacak yazar', () => {
    expect(statementAmounts({ type: 'SALES', status: 'ISSUED', grandTotal: 12_000 })).toEqual({
      debit: 12_000,
      credit: 0
    })
    expect(statementAmounts({ type: 'PURCHASE', status: 'ISSUED', grandTotal: 5_000 })).toEqual({
      debit: 0,
      credit: 5_000
    })
  })

  it('iptal ve taslak fatura bakiyeye yazılmaz', () => {
    expect(statementAmounts({ type: 'SALES', status: 'CANCELLED', grandTotal: 1 })).toEqual({
      debit: 0,
      credit: 0
    })
    expect(statementAmounts({ type: 'PURCHASE', status: 'DRAFT', grandTotal: 1 })).toEqual({
      debit: 0,
      credit: 0
    })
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
