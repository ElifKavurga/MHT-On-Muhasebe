import { describe, expect, it, vi } from 'vitest'
import type { AccountPartyRecord } from '@shared/types/account-party'
import {
  INITIAL_FILTERS,
  contactText,
  hasActiveFilters,
  loadCustomers,
  toListRequest,
  withFilterChange
} from './customers-list-model'

const record = (patch: Partial<AccountPartyRecord> = {}): AccountPartyRecord => ({
  id: 1,
  code: 'CARI-0001',
  name: 'Örnek Ticaret',
  type: 'CUSTOMER',
  taxOffice: null,
  taxNumber: null,
  phone: null,
  email: null,
  address: null,
  paymentTermDays: 0,
  creditLimit: 0,
  alacakBakiye: 0,
  borcBakiye: 0,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...patch
})

describe('toListRequest', () => {
  it('varsayılan süzgeç yalnızca aktifleri ister, tür ve aramayı göndermez', () => {
    expect(toListRequest(INITIAL_FILTERS)).toEqual({ isActive: true, page: 1, pageSize: 50 })
  })

  it('arama metnini kırpar, boşsa göndermez', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, search: '  beta ' })).toMatchObject({
      search: 'beta'
    })
    expect(toListRequest({ ...INITIAL_FILTERS, search: '   ' })).not.toHaveProperty('search')
  })

  it('tür ve durum seçimlerini eşler', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, type: 'SUPPLIER', status: 'passive' })).toEqual({
      type: 'SUPPLIER',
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

describe('withFilterChange', () => {
  it('süzgeç değişince sayfa 1e döner', () => {
    const next = withFilterChange({ ...INITIAL_FILTERS, page: 4 }, { type: 'BOTH' })
    expect(next).toMatchObject({ type: 'BOTH', page: 1 })
  })
})

describe('hasActiveFilters', () => {
  it('varsayılanda false, değişince true', () => {
    expect(hasActiveFilters(INITIAL_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, search: 'x' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, type: 'BOTH' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, status: 'all' })).toBe(true)
  })
})

describe('loadCustomers', () => {
  it('başarılı yanıtta kayıtları ve toplamı döner, isteği doğru kurar', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [record()], total: 1, page: 1, pageSize: 50 }
    })
    const state = await loadCustomers({ list }, INITIAL_FILTERS)
    expect(state).toEqual({ status: 'ready', items: [record()], total: 1 })
    expect(list).toHaveBeenCalledWith({ isActive: true, page: 1, pageSize: 50 })
  })

  it('kayıt yoksa boş durum verir; süzgeç varsa bunu işaretler', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: true, data: { items: [], total: 0, page: 1, pageSize: 50 } })
    expect(await loadCustomers({ list }, INITIAL_FILTERS)).toEqual({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadCustomers({ list }, { ...INITIAL_FILTERS, search: 'x' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu verir', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum açık değil.' })
    expect(await loadCustomers({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Oturum açık değil.'
    })
  })

  it('istisnada hata durumu verir', async () => {
    const list = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await loadCustomers({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Cariler yüklenemedi'
    })
  })
})

describe('contactText', () => {
  it('telefon ve e-postayı birleştirir, yoksa tire verir', () => {
    expect(contactText({ phone: '0532', email: 'a@b.com' })).toBe('0532 · a@b.com')
    expect(contactText({ phone: null, email: 'a@b.com' })).toBe('a@b.com')
    expect(contactText({ phone: null, email: null })).toBe('—')
  })
})
