import { describe, expect, it } from 'vitest'
import {
  type CashTransferValues,
  convertTransferValues,
  initialTransferValues,
  transferServerErrors
} from './cash-transfer-model'

const values = (patch: Partial<CashTransferValues> = {}): CashTransferValues => ({
  fromAccountId: 1,
  toAccountId: 2,
  amount: '1.250,50',
  date: '10.02.2026',
  description: '',
  ...patch
})

describe('virman formu', () => {
  it('başlangıçta tarih bugündür, hesaplar ve tutar boştur', () => {
    expect(initialTransferValues(new Date(2026, 1, 10))).toEqual({
      fromAccountId: null,
      toAccountId: null,
      amount: '',
      date: '10.02.2026',
      description: ''
    })
  })

  it('tutarı tam sayı kuruşa, tarihi ISO biçimine çevirir', () => {
    expect(convertTransferValues(values({ description: ' Kasadan bankaya ' }))).toEqual({
      ok: true,
      input: {
        fromAccountId: 1,
        toAccountId: 2,
        amount: 125_050,
        date: '2026-02-10',
        description: 'Kasadan bankaya'
      }
    })
  })

  it('boş formda her zorunlu alana hata verir', () => {
    const result = convertTransferValues(
      values({ fromAccountId: null, toAccountId: null, amount: '', date: '' })
    )
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: {
        fromAccountId: 'Çıkış hesabını seçin',
        toAccountId: 'Giriş hesabını seçin',
        amount: 'Tutarı girin',
        date: expect.stringContaining('geçerli bir tarih') as string
      }
    })
  })

  it.each(['abc', '0', '-5'])('geçersiz veya pozitif olmayan tutarı reddeder: %s', (amount) => {
    const result = convertTransferValues(values({ amount }))
    expect(!result.ok && result.fieldErrors.amount).toBeTruthy()
  })

  it('aynı hesap seçilirse hedef alanında hata verir (tutar boşken de)', () => {
    for (const amount of ['10', '']) {
      const result = convertTransferValues(values({ toAccountId: 1, amount }))
      expect(!result.ok && result.fieldErrors.toAccountId).toBe(
        'Giriş hesabı çıkış hesabından farklı olmalı'
      )
    }
  })

  it('sunucu hatalarından yalnızca form alanlarını alır', () => {
    expect(
      transferServerErrors({ fromAccountId: ['Pasif hesap kullanılamaz'], baska: ['x'] })
    ).toEqual({ fromAccountId: 'Pasif hesap kullanılamaz' })
  })
})
