import { describe, expect, it } from 'vitest'
import type { InvoicePaymentRecord } from '@shared/schemas/invoice-payment'
import {
  PAYMENTS_LOAD_ERROR,
  actionLabel,
  amountLabel,
  canTakePayment,
  convertValues,
  formTitle,
  initialValues,
  loadPayments,
  paidTotal,
  paymentStatus,
  serverFieldErrors,
  successNotice
} from './invoice-payment-model'

type Inv = Parameters<typeof paymentStatus>[0]

const inv = (over: Partial<Inv> = {}): Inv => ({
  type: 'SALES',
  status: 'ISSUED',
  grandTotal: 12_000,
  remainingAmount: 12_000,
  ...over
})

describe('ödeme durumu rozeti', () => {
  it('hiç ödeme yoksa Ödenmedi (gri)', () => {
    expect(paymentStatus(inv())).toMatchObject({
      key: 'UNPAID',
      text: 'Ödenmedi',
      color: 'default'
    })
  })

  it('kalan var ve ödeme yapılmışsa Kısmi ödendi (sarı)', () => {
    expect(paymentStatus(inv({ remainingAmount: 7_000 }))).toMatchObject({
      key: 'PARTIAL',
      text: 'Kısmi ödendi',
      color: 'gold'
    })
    expect(paymentStatus(inv({ remainingAmount: 1 }))?.key).toBe('PARTIAL')
  })

  it('kalan 0 ise Ödendi (yeşil)', () => {
    expect(paymentStatus(inv({ remainingAmount: 0 }))).toMatchObject({
      key: 'PAID',
      text: 'Ödendi',
      color: 'success'
    })
  })

  it('taslak, iptal ve kalanı bilinmeyen faturada rozet yoktur', () => {
    expect(paymentStatus(inv({ status: 'DRAFT', remainingAmount: null }))).toBeNull()
    expect(paymentStatus(inv({ status: 'CANCELLED', remainingAmount: null }))).toBeNull()
    expect(paymentStatus(inv({ remainingAmount: null }))).toBeNull()
  })
})

describe('ödenen toplam', () => {
  it('fatura toplamı eksi kalan tutardır', () => {
    expect(paidTotal(inv({ remainingAmount: 7_000 }))).toBe(5_000)
    expect(paidTotal(inv())).toBe(0)
    expect(paidTotal(inv({ remainingAmount: 0 }))).toBe(12_000)
  })

  it('onaylı olmayan faturada null döner', () => {
    expect(paidTotal(inv({ status: 'CANCELLED', remainingAmount: null }))).toBeNull()
  })
})

describe('ödeme düğmesi', () => {
  it('yalnızca kalanı olan onaylı faturada görünür', () => {
    expect(canTakePayment(inv())).toBe(true)
    expect(canTakePayment(inv({ remainingAmount: 1 }))).toBe(true)
    expect(canTakePayment(inv({ remainingAmount: 0 }))).toBe(false)
    expect(canTakePayment(inv({ status: 'CANCELLED', remainingAmount: null }))).toBe(false)
    expect(canTakePayment(inv({ status: 'DRAFT', remainingAmount: null }))).toBe(false)
  })

  it('satışta Tahsilat al, alışta Ödeme yap yazar', () => {
    expect(actionLabel('SALES')).toBe('Tahsilat al')
    expect(actionLabel('PURCHASE')).toBe('Ödeme yap')
    expect(amountLabel('SALES')).toBe('Tahsil edilen tutar')
    expect(amountLabel('PURCHASE')).toBe('Ödenen tutar')
    expect(successNotice('SALES')).toBe('Tahsilat kaydedildi')
    expect(successNotice('PURCHASE')).toBe('Ödeme kaydedildi')
    expect(formTitle('SALES', 'SF-1')).toBe('Tahsilat al: SF-1')
    expect(formTitle('PURCHASE', null)).toBe('Ödeme yap: numarasız fatura')
  })
})

describe('form başlangıç değeri', () => {
  it('tutar varsayılan olarak kalan bakiyedir', () => {
    expect(initialValues(123_450)).toEqual({
      cashAccountId: null,
      amount: '1.234,50',
      description: ''
    })
  })
})

describe('form doğrulaması', () => {
  const values = (over: Partial<Parameters<typeof convertValues>[2]> = {}) => ({
    cashAccountId: 3 as number | null,
    amount: '50,00',
    description: '',
    ...over
  })

  it('geçerli girdiyi kuruşa çevirir', () => {
    const r = convertValues(7, 12_000, values({ description: ' Nakit ' }))
    expect(r).toEqual({
      ok: true,
      input: { invoiceId: 7, cashAccountId: 3, amount: 5_000, description: 'Nakit' }
    })
  })

  it('varsayılan tutar (kalan bakiye) olduğu gibi kabul edilir', () => {
    const r = convertValues(7, 12_000, values({ amount: initialValues(12_000).amount }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.input.amount).toBe(12_000)
  })

  it('kalan bakiyeyi aşan tutarda amount alanı hata verir', () => {
    const r = convertValues(7, 12_000, values({ amount: '120,01' }))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.fieldErrors.amount).toContain('kalan bakiyeyi aşamaz')
      expect(r.fieldErrors.amount).toContain('120,00')
    }
  })

  it('hesap seçilmemişse ve tutar boşsa alan hataları döner', () => {
    const r = convertValues(7, 12_000, values({ cashAccountId: null, amount: '' }))
    expect(r).toEqual({
      ok: false,
      fieldErrors: { cashAccountId: 'Kasa veya banka hesabı seçin', amount: 'Tutarı girin' }
    })
  })

  it('sıfır, negatif ve geçersiz tutarı reddeder', () => {
    for (const amount of ['0', '0,00', '-5,00']) {
      const r = convertValues(7, 12_000, values({ amount }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.fieldErrors.amount).toBe('Tutar sıfırdan büyük olmalı')
    }
    const bad = convertValues(7, 12_000, values({ amount: '12.50' }))
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.fieldErrors.amount).toContain('geçerli değil')
  })

  it('çok uzun açıklamayı şema hatasıyla reddeder', () => {
    const r = convertValues(7, 12_000, values({ description: 'a'.repeat(301) }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors.description).toBeTruthy()
  })

  it('sunucu alan hatalarını form alanlarına eşler', () => {
    expect(
      serverFieldErrors({
        amount: ['En fazla 10,00 ₺ girilebilir'],
        other: ['x'],
        cashAccountId: []
      })
    ).toEqual({ amount: 'En fazla 10,00 ₺ girilebilir' })
    expect(serverFieldErrors(undefined)).toEqual({})
  })
})

describe('ödemeleri yükleme', () => {
  const record: InvoicePaymentRecord = {
    id: 1,
    invoiceId: 7,
    cashAccountId: 1,
    cashAccountName: 'Ana kasa',
    type: 'COLLECTION',
    amount: 5_000,
    date: '2026-02-03',
    description: null,
    createdAt: '2026-02-03T10:00:00Z'
  }

  it('kayıt varsa hazır, yoksa boş durum döner', async () => {
    const ready = await loadPayments(
      { listByInvoice: () => Promise.resolve({ ok: true, data: { items: [record] } }) },
      7
    )
    expect(ready).toEqual({ status: 'ready', items: [record] })
    const empty = await loadPayments(
      { listByInvoice: () => Promise.resolve({ ok: true, data: { items: [] } }) },
      7
    )
    expect(empty).toEqual({ status: 'empty' })
  })

  it('başarısız yanıt ve özel durum hata durumudur', async () => {
    const failed = await loadPayments(
      {
        listByInvoice: () =>
          Promise.resolve({ ok: false, code: 'NOT_FOUND', message: 'Fatura bulunamadı' })
      },
      7
    )
    expect(failed).toEqual({ status: 'error', message: 'Fatura bulunamadı' })
    const thrown = await loadPayments({ listByInvoice: () => Promise.reject(new Error('x')) }, 7)
    expect(thrown).toEqual({ status: 'error', message: PAYMENTS_LOAD_ERROR })
  })
})
