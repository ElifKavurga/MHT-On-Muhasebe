import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_FILTERS,
  convertValues,
  initialValues,
  isOverdue,
  kindDirectionText,
  loadCheques,
  serverFieldErrors,
  toListRequest
} from './cheques-model'

const valid = {
  ...initialValues('2026-12-05'),
  documentNumber: 'C-1',
  bankName: 'Ziraat',
  dueDate: '05.03.2027',
  amount: '1.250,50',
  accountPartyId: 1
}

describe('toListRequest', () => {
  it('vade ve süzgeçleri isteğe çevirir', () => {
    expect(toListRequest(DEFAULT_FILTERS, '2026-12-15')).toEqual({})
    expect(toListRequest({ ...DEFAULT_FILTERS, due: 'month' }, '2026-12-15')).toEqual({
      dueFrom: '2026-12-01',
      dueTo: '2026-12-31'
    })
    expect(toListRequest({ ...DEFAULT_FILTERS, due: 'next30' }, '2026-12-15')).toEqual({
      dueFrom: '2026-12-15',
      dueTo: '2027-01-14'
    })
    expect(
      toListRequest({ direction: 'ISSUED', status: 'PAID', due: 'overdue' }, '2026-12-15')
    ).toEqual({ dueTo: '2026-12-14', direction: 'ISSUED', status: 'PAID' })
  })
})

describe('isOverdue', () => {
  it('yalnızca açık (portföyde/verildi) ve vadesi geçmiş kayıt gecikmiştir', () => {
    expect(isOverdue({ status: 'PORTFOLIO', dueDate: '2026-12-14' }, '2026-12-15')).toBe(true)
    expect(isOverdue({ status: 'ISSUED', dueDate: '2026-12-14' }, '2026-12-15')).toBe(true)
    expect(isOverdue({ status: 'PORTFOLIO', dueDate: '2026-12-15' }, '2026-12-15')).toBe(false)
    expect(isOverdue({ status: 'COLLECTED', dueDate: '2026-01-01' }, '2026-12-15')).toBe(false)
    expect(isOverdue({ status: 'BOUNCED', dueDate: '2026-01-01' }, '2026-12-15')).toBe(false)
  })
})

describe('convertValues', () => {
  it('TL metnini kuruşa, tarihleri ISO biçimine çevirir', () => {
    expect(convertValues(valid)).toEqual({
      ok: true,
      input: {
        direction: 'RECEIVED',
        kind: 'CHEQUE',
        documentNumber: 'C-1',
        bankName: 'Ziraat',
        bankBranch: '',
        issueDate: '2026-12-05',
        dueDate: '2027-03-05',
        amount: 125_050,
        accountPartyId: 1,
        description: ''
      }
    })
  })

  it('senette banka alanları yok sayılır', () => {
    const r = convertValues({ ...valid, kind: 'NOTE', bankBranch: 'Şube' })
    expect(r.ok && r.input.bankName).toBe('')
    expect(r.ok && r.input.bankBranch).toBe('')
  })

  it('eksik alanlar için alan düzeyinde mesaj verir', () => {
    expect(convertValues(initialValues('2026-12-05'))).toEqual({
      ok: false,
      fieldErrors: {
        accountPartyId: 'Cari seçin',
        amount: 'Tutarı girin',
        dueDate: 'Vade tarihini girin'
      }
    })
  })

  it('numara boşsa, vade önceyse ve tutar geçersizse mesaj verir', () => {
    expect(convertValues({ ...valid, documentNumber: '' })).toMatchObject({
      ok: false,
      fieldErrors: { documentNumber: 'Çek/senet numarasını girin' }
    })
    expect(convertValues({ ...valid, dueDate: '01.11.2026' })).toMatchObject({
      ok: false,
      fieldErrors: { dueDate: 'Vade, düzenleme tarihinden önce olamaz' }
    })
    expect(convertValues({ ...valid, amount: 'abc' })).toMatchObject({
      ok: false,
      fieldErrors: { amount: 'Tutar geçerli değil. Örnek: 1.250,50' }
    })
  })
})

describe('yardımcılar ve yükleme', () => {
  it('tür metni ve sunucu alan hataları', () => {
    expect(kindDirectionText({ kind: 'NOTE', direction: 'ISSUED' })).toBe('Verilen senet')
    expect(serverFieldErrors({ documentNumber: ['Aynı numaralı kayıt var'], x: ['y'] })).toEqual({
      documentNumber: 'Aynı numaralı kayıt var'
    })
  })

  it('hazır, boş (süzgeçli/süzgeçsiz), hata ve özel durum', async () => {
    const data = { items: [{ id: 1 }], total: 5 }
    const ok = vi.fn().mockResolvedValue({ ok: true, data })
    expect((await loadCheques({ list: ok }, DEFAULT_FILTERS)).status).toBe('ready')
    const empty = vi.fn().mockResolvedValue({ ok: true, data: { items: [], total: 0 } })
    expect(await loadCheques({ list: empty }, DEFAULT_FILTERS)).toEqual({
      status: 'empty',
      hasFilters: false
    })
    expect(await loadCheques({ list: empty }, { ...DEFAULT_FILTERS, status: 'PAID' })).toEqual({
      status: 'empty',
      hasFilters: true
    })
    const failed = vi.fn().mockResolvedValue({ ok: false, message: 'Hata' })
    expect(await loadCheques({ list: failed }, DEFAULT_FILTERS)).toEqual({
      status: 'error',
      message: 'Hata'
    })
    const thrown = vi.fn().mockRejectedValue(new Error('x'))
    expect(await loadCheques({ list: thrown }, DEFAULT_FILTERS)).toEqual({
      status: 'error',
      message: 'Çek/senet kayıtları yüklenemedi'
    })
  })
})
