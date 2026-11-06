import { describe, expect, it, vi } from 'vitest'
import {
  NEGATIVE_STOCK_LOAD_ERROR,
  NEGATIVE_STOCK_SAVE_ERROR,
  loadNegativeStock,
  saveNegativeStock
} from './stock-settings-model'

const api = (get: unknown, set: unknown = vi.fn()) =>
  ({ get, set }) as unknown as Parameters<typeof loadNegativeStock>[0]

describe('loadNegativeStock', () => {
  it('kayıt yoksa engelli, "1" ise izinli döner', async () => {
    const none = vi.fn().mockResolvedValue({ ok: true, data: { key: 'k', value: null } })
    expect(await loadNegativeStock(api(none))).toEqual({ status: 'ready', allowed: false })
    expect(none).toHaveBeenCalledWith({ key: 'allow_negative_stock' })
    const on = vi.fn().mockResolvedValue({ ok: true, data: { key: 'k', value: '1' } })
    expect(await loadNegativeStock(api(on))).toEqual({ status: 'ready', allowed: true })
  })

  it('hata yanıtı ve istisna hata durumudur', async () => {
    const fail = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Olmadı' })
    expect(await loadNegativeStock(api(fail))).toEqual({ status: 'error', message: 'Olmadı' })
    const boom = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadNegativeStock(api(boom))).toEqual({
      status: 'error',
      message: NEGATIVE_STOCK_LOAD_ERROR
    })
  })
})

describe('saveNegativeStock', () => {
  it('izin için "1", engel için "0" yazar ve bildirim döner', async () => {
    const set = vi.fn().mockResolvedValueOnce({ ok: true, data: { key: 'k', value: '1' } })
    expect(await saveNegativeStock(api(vi.fn(), set), true)).toEqual({
      ok: true,
      allowed: true,
      notice: 'Negatif stoka izin verildi'
    })
    expect(set).toHaveBeenCalledWith({ key: 'allow_negative_stock', value: '1' })
    set.mockResolvedValueOnce({ ok: true, data: { key: 'k', value: '0' } })
    expect(await saveNegativeStock(api(vi.fn(), set), false)).toMatchObject({
      allowed: false,
      notice: 'Negatif stok engellendi'
    })
  })

  it('hata ve istisnada mesaj döner', async () => {
    const fail = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Olmadı' })
    expect(await saveNegativeStock(api(vi.fn(), fail), true)).toEqual({
      ok: false,
      message: 'Olmadı'
    })
    const boom = vi.fn().mockRejectedValue(new Error('x'))
    expect(await saveNegativeStock(api(vi.fn(), boom), true)).toEqual({
      ok: false,
      message: NEGATIVE_STOCK_SAVE_ERROR
    })
  })
})
