import { describe, expect, it, vi } from 'vitest'
import {
  MOVEMENT_TYPE_TAG,
  loadProductMovements,
  movementSource,
  signedQuantity
} from './stock-movements-model'

describe('gösterim', () => {
  it('giriş artı, çıkış eksi işaretli', () => {
    expect(signedQuantity({ type: 'IN', quantity: 5 })).toBe('+5')
    expect(signedQuantity({ type: 'OUT', quantity: 2 })).toBe('-2')
  })

  it('fatura yoksa tire', () => {
    expect(movementSource({ invoiceNumber: 'SAT-2026-0001' })).toBe('SAT-2026-0001')
    expect(movementSource({ invoiceNumber: null })).toBe('—')
  })

  it('tür etiketleri metin taşır', () => {
    expect(MOVEMENT_TYPE_TAG.IN.text).toBe('Giriş')
    expect(MOVEMENT_TYPE_TAG.OUT.text).toBe('Çıkış')
  })
})

describe('loadProductMovements', () => {
  it('ürün ve sayfa bilgisini iletir; kayıt varsa ready', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [{ id: 1 }], total: 1, page: 1, pageSize: 20 }
    })
    expect(await loadProductMovements({ list }, 7, 2)).toEqual({
      status: 'ready',
      items: [{ id: 1 }],
      total: 1
    })
    expect(list).toHaveBeenCalledWith({ productId: 7, page: 2, pageSize: 20 })
  })

  it('kayıt yoksa empty', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: true, data: { items: [], total: 0, page: 1, pageSize: 20 } })
    expect(await loadProductMovements({ list }, 1, 1)).toEqual({ status: 'empty' })
  })

  it('başarısız yanıtta sunucu mesajı, özel durumda genel mesaj', async () => {
    const failed = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Oturum kapalı' })
    expect(await loadProductMovements({ list: failed }, 1, 1)).toEqual({
      status: 'error',
      message: 'Oturum kapalı'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadProductMovements({ list: thrown }, 1, 1)).toEqual({
      status: 'error',
      message: 'Stok hareketleri yüklenemedi'
    })
  })
})
