import { describe, expect, it } from 'vitest'
import { invoiceInputSchema, invoiceItemInputSchema, invoiceListRequestSchema } from './invoice'

const item = { productId: 1, quantity: 2, unitPrice: 10_000, vatRate: 20 }
const valid = {
  invoiceNumber: 'FAT-2026-0001',
  type: 'SALES',
  accountPartyId: 3,
  issueDate: '2026-11-06',
  items: [item]
}

const messages = (input: unknown): string[] => {
  const r = invoiceInputSchema.safeParse(input)
  return r.success ? [] : r.error.issues.map((i) => i.message)
}

describe('invoiceItemInputSchema', () => {
  it('geçerli kalemi kabul eder', () => {
    expect(invoiceItemInputSchema.safeParse(item).success).toBe(true)
  })

  it.each([
    [{ ...item, productId: 0 }, 'Ürün seçin'],
    [{ ...item, productId: undefined }, 'Ürün seçin'],
    [{ ...item, quantity: 0 }, 'Miktar en az 1 olmalı'],
    [{ ...item, quantity: 1.5 }, 'Miktar tam sayı olmalı'],
    [{ ...item, unitPrice: -1 }, 'Birim fiyat negatif olamaz'],
    [{ ...item, unitPrice: 10.5 }, 'Birim fiyat tam sayı kuruş olmalı'],
    [{ ...item, vatRate: 18 }, 'KDV oranı 0, 1, 10, 20 değerlerinden biri olmalı']
  ])('geçersiz kalemi reddeder: %j', (input, message) => {
    const r = invoiceItemInputSchema.safeParse(input)
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.message)).toContain(message)
  })

  it('birim fiyat 0 olabilir (bedelsiz kalem)', () => {
    expect(invoiceItemInputSchema.safeParse({ ...item, unitPrice: 0 }).success).toBe(true)
  })

  it('istemciden gelen tutar alanlarını reddeder', () => {
    expect(invoiceItemInputSchema.safeParse({ ...item, lineTotal: 1 }).success).toBe(false)
    expect(invoiceItemInputSchema.safeParse({ ...item, vatAmount: 1 }).success).toBe(false)
  })
})

describe('invoiceInputSchema', () => {
  it('geçerli faturayı kabul eder ve varsayılanları doldurur', () => {
    const r = invoiceInputSchema.parse(valid)
    expect(r.dueDate).toBeNull()
    expect(r.description).toBe('')
  })

  it('fatura numarası boş olabilir (otomatik verilir) ama doluysa biçimli olmalı', () => {
    expect(invoiceInputSchema.parse({ ...valid, invoiceNumber: undefined }).invoiceNumber).toBe('')
    expect(invoiceInputSchema.parse({ ...valid, invoiceNumber: '  ' }).invoiceNumber).toBe('')
    expect(messages({ ...valid, invoiceNumber: 'FAT 1/2' })[0]).toMatch(
      /^Fatura numarası yalnızca harf, rakam ve tire içerebilir/
    )
  })

  it('tür SALES veya PURCHASE olmalı', () => {
    expect(invoiceInputSchema.safeParse({ ...valid, type: 'PURCHASE' }).success).toBe(true)
    expect(messages({ ...valid, type: 'OTHER' })).toContain('Fatura türünü seçin (satış veya alış)')
    expect(messages({ ...valid, type: undefined })).toContain(
      'Fatura türünü seçin (satış veya alış)'
    )
  })

  it('cari seçimi zorunlu', () => {
    expect(messages({ ...valid, accountPartyId: undefined })).toContain('Cari seçin')
    expect(messages({ ...valid, accountPartyId: 0 })).toContain('Cari seçin')
  })

  it('tarihler geçerli olmalı, vade fatura tarihinden önce olamaz', () => {
    expect(messages({ ...valid, issueDate: '2026-02-30' })).toContain(
      'Fatura tarihi geçerli bir tarih olmalı'
    )
    expect(messages({ ...valid, issueDate: '06.11.2026' })).toContain(
      'Fatura tarihi geçerli bir tarih olmalı (YYYY-AA-GG)'
    )
    expect(messages({ ...valid, dueDate: '2026-11-05' })).toContain(
      'Vade tarihi fatura tarihinden önce olamaz'
    )
    expect(invoiceInputSchema.safeParse({ ...valid, dueDate: '2026-11-06' }).success).toBe(true)
  })

  it('en az bir kalem gerekir', () => {
    expect(messages({ ...valid, items: [] })).toContain('En az bir kalem ekleyin')
  })

  it('kalem hatası fatura düzeyinde yakalanır', () => {
    expect(messages({ ...valid, items: [{ ...item, quantity: 0 }] })).toContain(
      'Miktar en az 1 olmalı'
    )
  })

  it('toplam alanları girdide kabul edilmez (kalemlerden türetilir)', () => {
    for (const key of ['subtotal', 'vatTotal', 'grandTotal', 'status']) {
      expect(invoiceInputSchema.safeParse({ ...valid, [key]: 1 }).success).toBe(false)
    }
  })
})

describe('invoiceListRequestSchema', () => {
  it('varsayılanları doldurur', () => {
    expect(invoiceListRequestSchema.parse({})).toEqual({ page: 1, pageSize: 50 })
  })

  it('tarih aralığı ters olamaz, bilinmeyen alan reddedilir', () => {
    expect(
      invoiceListRequestSchema.safeParse({ dateFrom: '2026-11-06', dateTo: '2026-11-05' }).success
    ).toBe(false)
    expect(invoiceListRequestSchema.safeParse({ status: 'PAID' }).success).toBe(false)
    expect(invoiceListRequestSchema.safeParse({ foo: 1 }).success).toBe(false)
    expect(
      invoiceListRequestSchema.safeParse({ type: 'SALES', status: 'DRAFT', dateFrom: '2026-01-01' })
        .success
    ).toBe(true)
  })
})
