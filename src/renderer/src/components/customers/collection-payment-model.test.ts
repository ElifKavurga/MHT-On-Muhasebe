import { describe, expect, it, vi } from 'vitest'
import {
  convertValues,
  loadAccountOptions,
  modalTitle,
  serverFieldErrors,
  successNotice
} from './collection-payment-model'

describe('convertValues', () => {
  it('TL metnini kuruşa çevirir', () => {
    const r = convertValues(7, { cashAccountId: 2, amount: '1.250,50', description: ' Elden ' })
    expect(r).toEqual({
      ok: true,
      input: { accountPartyId: 7, cashAccountId: 2, amount: 125_050, description: 'Elden' }
    })
  })

  it('hesap seçilmemiş ve tutar boşsa alan hataları verir', () => {
    const r = convertValues(7, { cashAccountId: null, amount: '', description: '' })
    expect(r).toEqual({
      ok: false,
      fieldErrors: { cashAccountId: 'Kasa veya banka hesabı seçin', amount: 'Tutarı girin' }
    })
  })

  it('geçersiz, sıfır ve negatif tutar reddedilir', () => {
    for (const amount of ['abc', '0', '-5']) {
      const r = convertValues(7, { cashAccountId: 1, amount, description: '' })
      expect(r.ok).toBe(false)
    }
  })

  it('çok uzun açıklama alan hatası olur', () => {
    const r = convertValues(7, { cashAccountId: 1, amount: '10', description: 'x'.repeat(301) })
    expect(r).toMatchObject({
      ok: false,
      fieldErrors: { description: 'Açıklama en fazla 300 karakter olmalı' }
    })
  })
})

describe('metinler ve sunucu hataları', () => {
  it('başlık ve bildirim türe göre değişir', () => {
    expect(modalTitle('COLLECTION', 'Ali')).toBe('Tahsilat al: Ali')
    expect(modalTitle('PAYMENT', 'Ali')).toBe('Ödeme yap: Ali')
    expect(successNotice('COLLECTION')).toBe('Tahsilat kaydedildi')
    expect(successNotice('PAYMENT')).toBe('Ödeme kaydedildi')
  })

  it('sunucu alan hatalarını eşler, bilinmeyen alanları atar', () => {
    expect(serverFieldErrors({ cashAccountId: ['Pasif'], other: ['x'] })).toEqual({
      cashAccountId: 'Pasif'
    })
    expect(serverFieldErrors(undefined)).toEqual({})
  })
})

describe('loadAccountOptions', () => {
  it('hesap yoksa empty, hata varsa error, özel durumda error döner', async () => {
    const empty = vi.fn().mockResolvedValue({ ok: true, data: { items: [], total: 0 } })
    expect(await loadAccountOptions({ list: empty })).toEqual({ status: 'empty' })
    const fail = vi.fn().mockResolvedValue({ ok: false, code: 'X', message: 'Olmadı' })
    expect(await loadAccountOptions({ list: fail })).toEqual({ status: 'error', message: 'Olmadı' })
    const boom = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadAccountOptions({ list: boom })).toMatchObject({ status: 'error' })
  })

  it('hesaplar varsa ready döner', async () => {
    const items: unknown[] = [{ id: 1 }]
    const ok = vi.fn().mockResolvedValue({ ok: true, data: { items, total: 1 } })
    expect(await loadAccountOptions({ list: ok })).toEqual({ status: 'ready', accounts: items })
  })
})
