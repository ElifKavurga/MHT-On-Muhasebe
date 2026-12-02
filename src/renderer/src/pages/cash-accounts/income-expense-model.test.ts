import { describe, expect, it, vi } from 'vitest'
import {
  categoryOptions,
  convertValues,
  initialValues,
  loadIncomeExpenses,
  serverFieldErrors,
  toListRequest
} from './income-expense-model'

const valid = {
  ...initialValues('2026-12-05'),
  category: 'Kira',
  cashAccountId: 1,
  amount: '1.250,50'
}

describe('toListRequest', () => {
  it('dönem ve tür süzgecini isteğe çevirir', () => {
    expect(toListRequest('month', 'ALL', '2026-12-15')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    })
    expect(toListRequest('lastMonth', 'INCOME', '2026-01-10')).toEqual({
      startDate: '2025-12-01',
      endDate: '2025-12-31',
      type: 'INCOME'
    })
    expect(toListRequest('all', 'EXPENSE')).toEqual({ type: 'EXPENSE' })
  })
})

describe('convertValues', () => {
  it('TL metnini kuruşa, tarihi ISO biçimine çevirir', () => {
    const r = convertValues(valid)
    expect(r).toEqual({
      ok: true,
      input: {
        type: 'EXPENSE',
        category: 'Kira',
        amount: 125_050,
        date: '2026-12-05',
        cashAccountId: 1,
        documentNo: '',
        description: ''
      }
    })
  })

  it('eksik alanlar için alan düzeyinde mesaj verir', () => {
    const r = convertValues(initialValues('2026-12-05'))
    expect(r).toEqual({
      ok: false,
      fieldErrors: {
        category: 'Kategori seçin',
        cashAccountId: 'Kasa veya banka hesabı seçin',
        amount: 'Tutarı girin'
      }
    })
  })

  it('geçersiz tutar ve tarih; türe uymayan kategori', () => {
    const bad = convertValues({ ...valid, amount: 'abc', date: '31.02.2026' })
    expect(bad).toMatchObject({
      ok: false,
      fieldErrors: { amount: 'Tutar geçerli değil. Örnek: 1.250,50' }
    })
    expect(!bad.ok && bad.fieldErrors.date).toMatch(/gün\.ay\.yıl/)
    expect(convertValues({ ...valid, category: 'Faiz geliri' })).toEqual({
      ok: false,
      fieldErrors: { category: 'Kategori seçilen türe uygun olmalı' }
    })
  })
})

describe('kategori ve sunucu hataları', () => {
  it('kategori seçenekleri türe göre gelir', () => {
    expect(categoryOptions('INCOME').map((o) => o.value)).toContain('Faiz geliri')
    expect(categoryOptions('EXPENSE').map((o) => o.value)).not.toContain('Faiz geliri')
  })
  it('bilinmeyen sunucu alanı yok sayılır', () => {
    expect(serverFieldErrors({ cashAccountId: ['Pasif'], x: ['y'] })).toEqual({
      cashAccountId: 'Pasif'
    })
  })
})

describe('loadIncomeExpenses', () => {
  const data = { items: [{ id: 1 }], incomeTotal: 0, expenseTotal: 0 }
  it('hazır, boş, sunucu hatası ve özel durum', async () => {
    const ok = vi.fn().mockResolvedValue({ ok: true, data })
    expect((await loadIncomeExpenses({ list: ok }, {})).status).toBe('ready')
    const empty = vi.fn().mockResolvedValue({ ok: true, data: { ...data, items: [] } })
    expect((await loadIncomeExpenses({ list: empty }, {})).status).toBe('empty')
    const failed = vi.fn().mockResolvedValue({ ok: false, message: 'Hata' })
    expect(await loadIncomeExpenses({ list: failed }, {})).toEqual({
      status: 'error',
      message: 'Hata'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadIncomeExpenses({ list: thrown }, {})).toEqual({
      status: 'error',
      message: 'Gelir ve gider kayıtları yüklenemedi'
    })
  })
})
