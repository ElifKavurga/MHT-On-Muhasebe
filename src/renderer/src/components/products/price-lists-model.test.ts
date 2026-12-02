import { describe, expect, it, vi } from 'vitest'
import {
  EMPTY_LIST_FORM,
  INITIAL_BULK,
  bulkNotice,
  convertBulk,
  convertListForm,
  loadProductOptions,
  parsePercentBp
} from './price-lists-model'

describe('parsePercentBp', () => {
  it.each([
    ['10', 1000],
    ['10,5', 1050],
    ['-5,25', -525],
    ['+3', 300],
    ['0,5', 50]
  ])('%s -> %i', (text, bp) => {
    expect(parsePercentBp(text)).toBe(bp)
  })
  it.each(['', 'abc', '10,555', '1.5', '10%'])('geçersiz: "%s"', (text) => {
    expect(parsePercentBp(text)).toBeNull()
  })
})

describe('convertListForm', () => {
  const row = { productId: 4, label: 'Kalem', priceText: '9,50' }
  it('adı ve fiyatları isteğe çevirir (kuruş)', () => {
    expect(
      convertListForm({ ...EMPTY_LIST_FORM, name: ' Toptan ', rows: [row], partyIds: [2] })
    ).toEqual({
      ok: true,
      request: {
        name: 'Toptan',
        isActive: true,
        items: [{ productId: 4, price: 950 }],
        partyIds: [2]
      }
    })
  })
  it('kayıtlı listede kimlik taşınır', () => {
    const r = convertListForm({ ...EMPTY_LIST_FORM, id: 7, name: 'Toptan' })
    expect(r.ok && r.request.id).toBe(7)
  })
  it('kısa ad ve geçersiz fiyat alan hatası verir', () => {
    const r = convertListForm({
      ...EMPTY_LIST_FORM,
      name: 'A',
      rows: [
        { ...row, priceText: '' },
        { productId: 5, label: 'X', priceText: 'abc' }
      ]
    })
    expect(r).toMatchObject({ ok: false, errors: { name: expect.any(String) as string } })
    expect(!r.ok && Object.keys(r.errors.rows)).toEqual(['4', '5'])
  })
})

describe('convertBulk', () => {
  const base = { ...INITIAL_BULK, productIds: [1, 2], valueText: '10' }
  it('yüzde ve tutar kipleri; hedef kart veya liste', () => {
    expect(convertBulk(base, false)).toEqual({
      ok: true,
      request: {
        target: { kind: 'card' },
        productIds: [1, 2],
        mode: 'percent',
        value: 1000,
        rounding: 'kurus',
        apply: false
      }
    })
    expect(
      convertBulk(
        { ...base, mode: 'amount', valueText: '-2,50', target: 9, rounding: 'lira' },
        true
      )
    ).toMatchObject({
      ok: true,
      request: {
        target: { kind: 'list', priceListId: 9 },
        value: -250,
        rounding: 'lira',
        apply: true
      }
    })
  })
  it('ürün seçilmemiş ve geçersiz değer alan hatası verir', () => {
    expect(convertBulk({ ...base, productIds: [], valueText: 'x' }, false)).toMatchObject({
      ok: false,
      errors: { productIds: expect.any(String) as string, valueText: expect.any(String) as string }
    })
  })
  it('bildirim metni', () => {
    expect(bulkNotice(3, 'card')).toBe('3 ürünün kart satış fiyatı güncellendi')
    expect(bulkNotice(1, 'list')).toBe('1 ürünün liste fiyatı güncellendi')
  })
})

describe('loadProductOptions', () => {
  const product = (id: number) => ({
    id,
    code: id === 1 ? 'K1' : null,
    name: `P${String(id)}`,
    salePrice: 100 * id
  })
  it('sayfa sayfa yükler', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { items: [product(1)], total: 2 } })
      .mockResolvedValueOnce({ ok: true, data: { items: [product(2)], total: 2 } })
    const r = await loadProductOptions({ list })
    expect(r).toEqual({
      ok: true,
      options: [
        { id: 1, label: 'K1 · P1', salePrice: 100 },
        { id: 2, label: 'P2', salePrice: 200 }
      ]
    })
    expect(list).toHaveBeenCalledTimes(2)
  })
  it('hata ve istisnada ok:false', async () => {
    expect(
      await loadProductOptions({
        list: () => Promise.resolve({ ok: false, code: 'X', message: 'Hata' })
      } as never)
    ).toEqual({ ok: false, message: 'Hata' })
    expect(await loadProductOptions({ list: () => Promise.reject(new Error('x')) })).toEqual({
      ok: false,
      message: 'Ürünler yüklenemedi'
    })
  })
})
