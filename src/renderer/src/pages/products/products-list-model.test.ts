import { describe, expect, it, vi } from 'vitest'
import type { ProductRecord } from '@shared/types/product'
import {
  INITIAL_FILTERS,
  hasActiveFilters,
  loadProducts,
  orDash,
  stockLevel,
  toListRequest,
  vatText,
  withFilterChange
} from './products-list-model'

const record = (patch: Partial<ProductRecord> = {}): ProductRecord => ({
  id: 1,
  code: 'STK-0001',
  name: 'Kalem',
  barcode: null,
  unit: 'ADET',
  vatRate: 20,
  purchasePrice: 1000,
  salePrice: 1500,
  stockQuantity: 10,
  criticalStockLevel: 5,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch
})

describe('toListRequest', () => {
  it('varsayılan süzgeç yalnızca aktifleri ister, birim ve aramayı göndermez', () => {
    expect(toListRequest(INITIAL_FILTERS)).toEqual({ isActive: true, page: 1, pageSize: 50 })
  })

  it('arama metnini kırpar, boşsa göndermez', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, search: '  kalem ' })).toMatchObject({
      search: 'kalem'
    })
    expect(toListRequest({ ...INITIAL_FILTERS, search: '   ' })).not.toHaveProperty('search')
  })

  it('birim ve durum seçimlerini eşler', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, unit: 'KG', status: 'passive' })).toEqual({
      unit: 'KG',
      isActive: false,
      page: 1,
      pageSize: 50
    })
    expect(toListRequest({ ...INITIAL_FILTERS, status: 'all' })).toMatchObject({ isActive: 'all' })
  })

  it('sayfa ve sayfa boyutunu iletir', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, page: 3, pageSize: 25 })).toMatchObject({
      page: 3,
      pageSize: 25
    })
  })
})

describe('withFilterChange ve hasActiveFilters', () => {
  it('süzgeç değişince sayfa 1e döner', () => {
    expect(withFilterChange({ ...INITIAL_FILTERS, page: 4 }, { unit: 'KG' })).toMatchObject({
      unit: 'KG',
      page: 1
    })
  })

  it('varsayılanda false, değişince true', () => {
    expect(hasActiveFilters(INITIAL_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, search: 'x' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, unit: 'KG' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, status: 'all' })).toBe(true)
  })
})

describe('loadProducts', () => {
  it('başarılı yanıtta kayıtları ve toplamı döner, isteği doğru kurar', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [record()], total: 1, page: 1, pageSize: 50 }
    })
    expect(await loadProducts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'ready',
      items: [record()],
      total: 1
    })
    expect(list).toHaveBeenCalledWith({ isActive: true, page: 1, pageSize: 50 })
  })

  it('kayıt yoksa boş durum verir; süzgeç varsa bunu işaretler', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: true, data: { items: [], total: 0, page: 1, pageSize: 50 } })
    expect(await loadProducts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadProducts({ list }, { ...INITIAL_FILTERS, search: 'x' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu verir', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum açık değil.' })
    expect(await loadProducts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Oturum açık değil.'
    })
  })

  it('istisnada hata durumu verir', async () => {
    const list = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await loadProducts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Ürünler yüklenemedi'
    })
  })
})

describe('stockLevel', () => {
  it('stok kritik seviyenin altındaysa low, eşitse veya üstündeyse ok', () => {
    expect(stockLevel({ stockQuantity: 4, criticalStockLevel: 5 })).toBe('low')
    expect(stockLevel({ stockQuantity: 5, criticalStockLevel: 5 })).toBe('ok')
    expect(stockLevel({ stockQuantity: 50, criticalStockLevel: 5 })).toBe('ok')
  })

  it('kritik seviye 0 ise yalnızca eksi stokta uyarır', () => {
    expect(stockLevel({ stockQuantity: 0, criticalStockLevel: 0 })).toBe('ok')
    expect(stockLevel({ stockQuantity: -1, criticalStockLevel: 0 })).toBe('low')
  })
})

describe('metin yardımcıları', () => {
  it('KDV oranını yüzde olarak yazar', () => {
    expect([0, 1, 10, 20].map(vatText)).toEqual(['%0', '%1', '%10', '%20'])
  })

  it('boş değerler için tire verir', () => {
    expect(orDash(null)).toBe('—')
    expect(orDash('')).toBe('—')
    expect(orDash('STK-0001')).toBe('STK-0001')
  })
})
