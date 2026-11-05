import { describe, expect, it, vi } from 'vitest'
import type { CashAccountRecord } from '@shared/types/cash-account'
import {
  INITIAL_FILTERS,
  TYPE_FILTER_OPTIONS,
  TYPE_LABELS,
  bankText,
  hasActiveFilters,
  loadCashAccounts,
  orDash,
  toListRequest,
  withFilterChange
} from './cash-accounts-list-model'

const record = (patch: Partial<CashAccountRecord> = {}): CashAccountRecord => ({
  id: 1,
  code: 'KSA-0001',
  name: 'Ana kasa',
  type: 'CASH',
  bankName: null,
  iban: null,
  accountNumber: null,
  balance: 0,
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
    expect(toListRequest({ ...INITIAL_FILTERS, search: '  tr33 ' })).toMatchObject({
      search: 'tr33'
    })
    expect(toListRequest({ ...INITIAL_FILTERS, search: '   ' })).not.toHaveProperty('search')
  })

  it('tür ve durum seçimlerini eşler', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, type: 'POS', status: 'passive' })).toEqual({
      type: 'POS',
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

describe('süzgeç yardımcıları', () => {
  it('süzgeç değişince sayfa 1e döner', () => {
    expect(withFilterChange({ ...INITIAL_FILTERS, page: 4 }, { type: 'BANK' })).toMatchObject({
      type: 'BANK',
      page: 1
    })
  })

  it('varsayılanda false, değişince true', () => {
    expect(hasActiveFilters(INITIAL_FILTERS)).toBe(false)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, search: 'x' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, type: 'BANK' })).toBe(true)
    expect(hasActiveFilters({ ...INITIAL_FILTERS, status: 'all' })).toBe(true)
  })

  it('tür seçenekleri Tümü ile başlar ve üç türü Türkçe adlarıyla içerir', () => {
    expect(TYPE_FILTER_OPTIONS.map((o) => o.label)).toEqual([
      'Tümü',
      'Nakit kasa',
      'Banka hesabı',
      'POS cihazı'
    ])
    expect(TYPE_LABELS.BANK).toBe('Banka hesabı')
  })
})

describe('loadCashAccounts', () => {
  it('başarılı yanıtta kayıtları ve toplamı döner, isteği doğru kurar', async () => {
    const list = vi.fn().mockResolvedValue({
      ok: true,
      data: { items: [record()], total: 1, page: 1, pageSize: 50 }
    })
    expect(await loadCashAccounts({ list }, INITIAL_FILTERS)).toEqual({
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
    expect(await loadCashAccounts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadCashAccounts({ list }, { ...INITIAL_FILTERS, search: 'x' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
  })

  it('başarısız yanıtta sunucu mesajıyla hata durumu verir', async () => {
    const list = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'UNAUTHORIZED', message: 'Oturum açık değil.' })
    expect(await loadCashAccounts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Oturum açık değil.'
    })
  })

  it('istisnada hata durumu verir', async () => {
    const list = vi.fn().mockRejectedValue(new Error('köprü koptu'))
    expect(await loadCashAccounts({ list }, INITIAL_FILTERS)).toEqual({
      status: 'error',
      message: 'Hesaplar yüklenemedi'
    })
  })
})

describe('metin yardımcıları', () => {
  it('banka adı ve IBAN ı birleştirir, kasada tire verir', () => {
    expect(bankText({ bankName: 'Örnek Bankası', iban: 'TR330006100519786457841326' })).toBe(
      'Örnek Bankası · TR330006100519786457841326'
    )
    expect(bankText({ bankName: 'Örnek Bankası', iban: null })).toBe('Örnek Bankası')
    expect(bankText({ bankName: null, iban: null })).toBe('—')
  })

  it('boş değerler için tire verir', () => {
    expect(orDash(null)).toBe('—')
    expect(orDash('')).toBe('—')
    expect(orDash('KSA-0001')).toBe('KSA-0001')
  })
})
