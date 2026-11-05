import { describe, expect, it } from 'vitest'
import { type AccountPartyRecord, ACCOUNT_PARTY_TYPE_LABELS } from '@shared/types/account-party'
import { convertFormValues, toFormValues } from '@renderer/components/customers/customer-form-model'
import {
  INITIAL_FILTERS,
  TYPE_FILTER_OPTIONS,
  TYPE_TAG_COLOR,
  toListRequest
} from './customers-list-model'

const supplier: AccountPartyRecord = {
  id: 3,
  code: 'CARI-0003',
  name: 'Anadolu Tedarik',
  type: 'SUPPLIER',
  taxOffice: null,
  taxNumber: null,
  phone: null,
  email: null,
  address: null,
  paymentTermDays: 45,
  creditLimit: 0,
  alacakBakiye: 0,
  borcBakiye: 1_250_050,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

describe('tür süzgeci ve etiketler', () => {
  it('süzgeç seçenekleri Tümü, Müşteri, Tedarikçi ve Müşteri ve tedarikçi', () => {
    expect(TYPE_FILTER_OPTIONS.map((o) => o.label)).toEqual([
      'Tümü',
      'Müşteri',
      'Tedarikçi',
      'Müşteri ve tedarikçi'
    ])
  })

  it('süzgeç etiketleri tür adlarıyla birebir aynıdır', () => {
    for (const type of ['CUSTOMER', 'SUPPLIER', 'BOTH'] as const) {
      const option = TYPE_FILTER_OPTIONS.find((o) => o.value === type)
      expect(option?.label).toBe(ACCOUNT_PARTY_TYPE_LABELS[type])
    }
  })

  it('tedarikçi ve müşteri-tedarikçi için istek türü iletir', () => {
    expect(toListRequest({ ...INITIAL_FILTERS, type: 'SUPPLIER' })).toMatchObject({
      type: 'SUPPLIER'
    })
    expect(toListRequest({ ...INITIAL_FILTERS, type: 'BOTH' })).toMatchObject({ type: 'BOTH' })
  })

  it('üç türün etiket rengi birbirinden farklıdır (renge ek olarak metin de vardır)', () => {
    const colors = Object.values(TYPE_TAG_COLOR)
    expect(new Set(colors).size).toBe(3)
    expect(Object.values(ACCOUNT_PARTY_TYPE_LABELS).every((l) => l.length > 0)).toBe(true)
  })
})

describe('tedarikçi formu', () => {
  it('düzenlemede tür ve vade günü forma yansır', () => {
    expect(toFormValues({ mode: 'edit', record: supplier })).toMatchObject({
      type: 'SUPPLIER',
      paymentTermDays: '45'
    })
  })

  it('vade günü ve tür kaydederken değişmeden geri döner; bakiye forma girmez', () => {
    const values = toFormValues({ mode: 'edit', record: supplier })
    const result = convertFormValues(values)
    expect(result.ok && result.input).toMatchObject({ type: 'SUPPLIER', paymentTermDays: 45 })
    expect(values).not.toHaveProperty('borcBakiye')
    expect(result.ok && result.input).not.toHaveProperty('borcBakiye')
  })

  it('müşteri ve tedarikçi türü ile vade günü birlikte kabul edilir', () => {
    const result = convertFormValues({
      ...toFormValues({ mode: 'create' }),
      name: 'Beta Hem Hem',
      type: 'BOTH',
      paymentTermDays: '30'
    })
    expect(result.ok && result.input).toMatchObject({ type: 'BOTH', paymentTermDays: 30 })
  })
})
