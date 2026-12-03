import { describe, expect, it } from 'vitest'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import type { AccountPartyRecord } from '@shared/types/account-party'
import {
  type InvoiceFormValues,
  convertFormValues,
  draftSuccessMessage,
  emptyItem,
  errorsAfterRemoving,
  formTitle,
  isPartyLocked,
  initialValues,
  liveTotals,
  parseDiscount,
  mergeParties,
  parseQuantity,
  parseUnitPrice,
  partyTypesFor,
  productDefaults,
  serverFieldErrors,
  successMessage,
  toFormValues,
  valuesFor
} from './invoice-form-model'

const valid = (patch: Partial<InvoiceFormValues> = {}): InvoiceFormValues => ({
  type: 'SALES',
  accountPartyId: 3,
  issueDate: '06.11.2026',
  dueDate: '',
  invoiceNumber: '',
  description: '',
  discountTotal: '0,00',
  items: [
    { productId: 1, quantity: '2', unitPrice: '100,00', discountAmount: '0,00', vatRate: 20 }
  ],
  ...patch
})

describe('initialValues', () => {
  it('satış, bugünün tarihi ve tek boş kalem ile başlar', () => {
    const v = initialValues(new Date(2026, 10, 6))
    expect(v).toMatchObject({
      type: 'SALES',
      accountPartyId: null,
      issueDate: '06.11.2026',
      dueDate: '',
      invoiceNumber: ''
    })
    expect(v.items).toEqual([emptyItem()])
  })
})

describe('parseQuantity / parseUnitPrice', () => {
  it('miktar yalnızca rakamdır', () => {
    expect(parseQuantity('12')).toBe(12)
    expect(parseQuantity(' 5 ')).toBe(5)
    expect(parseQuantity('')).toBeNull()
    expect(parseQuantity('1,5')).toBeNull()
    expect(parseQuantity('-1')).toBeNull()
    expect(parseQuantity('abc')).toBeNull()
  })

  it('birim fiyat TL metninden kuruşa çevrilir', () => {
    expect(parseUnitPrice('1.250,50')).toBe(125_050)
    expect(parseUnitPrice('12')).toBe(1_200)
    expect(parseUnitPrice('0,5')).toBe(50)
    expect(parseUnitPrice('')).toBe(0)
    expect(parseUnitPrice('12.50')).toBeNull()
    expect(parseUnitPrice('-5')).toBeNull()
    expect(parseUnitPrice('abc')).toBeNull()
  })
})

describe('liveTotals', () => {
  it('satır ve genel toplamı KDV dahil hesaplar', () => {
    const t = liveTotals([
      { productId: 1, quantity: '2', unitPrice: '100,00', discountAmount: '0,00', vatRate: 20 },
      { productId: 2, quantity: '1', unitPrice: '50,50', discountAmount: '0,00', vatRate: 10 }
    ])
    expect(t.lines).toEqual([24_000, 5_555])
    expect(t).toMatchObject({ subtotal: 25_050, vatTotal: 4_505, grandTotal: 29_555 })
  })

  it('KDV kalem bazında yuvarlanır (sunucuyla aynı sonuç)', () => {
    const t = liveTotals([
      { productId: 1, quantity: '3', unitPrice: '3,33', discountAmount: '0,00', vatRate: 1 },
      { productId: 2, quantity: '3', unitPrice: '3,33', discountAmount: '0,00', vatRate: 10 }
    ])
    expect(t).toMatchObject({ subtotal: 1_998, vatTotal: 110, grandTotal: 2_108 })
  })

  it('geçersiz veya boş satır 0 sayılır, diğerleri etkilenmez', () => {
    const t = liveTotals([
      { productId: 1, quantity: '', unitPrice: '100,00', discountAmount: '0,00', vatRate: 20 },
      { productId: 2, quantity: '1', unitPrice: 'abc', discountAmount: '0,00', vatRate: 20 },
      { productId: 3, quantity: '1', unitPrice: '10,00', discountAmount: '0,00', vatRate: 0 }
    ])
    expect(t.lines).toEqual([0, 0, 1_000])
    expect(t.grandTotal).toBe(1_000)
  })

  it('aşırı büyük satır 0 sayılır', () => {
    const t = liveTotals([
      {
        productId: 1,
        quantity: '9999999',
        unitPrice: '99.999.999.999,99',
        discountAmount: '0,00',
        vatRate: 20
      }
    ])
    expect(t.grandTotal).toBe(0)
  })

  it('kalem yoksa sıfır', () => {
    expect(liveTotals([])).toEqual({
      lines: [],
      grossTotal: 0,
      discountTotal: 0,
      subtotal: 0,
      vatTotal: 0,
      grandTotal: 0
    })
  })
})

describe('productDefaults', () => {
  const product = { salePrice: 125_050, purchasePrice: 80_000, vatRate: 10 as const }
  it('satışta satış fiyatı, alışta alış fiyatı; KDV ürününkidir', () => {
    expect(productDefaults('SALES', product)).toEqual({
      unitPrice: '1.250,50',
      vatRate: 10
    })
    expect(productDefaults('PURCHASE', product)).toEqual({
      unitPrice: '800,00',
      vatRate: 10
    })
  })
})

describe('cari seçimi', () => {
  it('tür uyumlu cari türleri', () => {
    expect(partyTypesFor('SALES')).toEqual(['CUSTOMER', 'BOTH'])
    expect(partyTypesFor('PURCHASE')).toEqual(['SUPPLIER', 'BOTH'])
  })

  it('listeleri birleştirir, tekrarı atar, Türkçe ada göre sıralar', () => {
    const p = (id: number, name: string): AccountPartyRecord =>
      ({ id, name }) as unknown as AccountPartyRecord
    const merged = mergeParties([
      [p(1, 'Zeynep'), p(2, 'Çağla')],
      [p(2, 'Çağla'), p(3, 'Ali')]
    ])
    expect(merged.map((x) => x.name)).toEqual(['Ali', 'Çağla', 'Zeynep'])
  })
})

describe('convertFormValues', () => {
  it('geçerli formu şema girdisine çevirir: tarih ISO, fiyat kuruş', () => {
    const r = convertFormValues(valid({ dueDate: '30.11.2026', description: ' not ' }))
    expect(r).toEqual({
      ok: true,
      input: {
        invoiceNumber: '',
        type: 'SALES',
        accountPartyId: 3,
        issueDate: '2026-11-06',
        dueDate: '2026-11-30',
        description: 'not',
        discountTotal: 0,
        items: [{ productId: 1, quantity: 2, unitPrice: 10_000, discountAmount: 0, vatRate: 20 }]
      }
    })
  })

  it('cari ve ürün seçilmemişse alan hataları verir', () => {
    const r = convertFormValues(
      valid({ accountPartyId: null, items: [{ ...emptyItem(), productId: null }] })
    )
    expect(r).toMatchObject({
      ok: false,
      fieldErrors: { accountPartyId: 'Cari seçin', 'items.0.productId': 'Ürün seçin' }
    })
  })

  it('geçersiz miktar ve fiyat kalem altında Türkçe hata verir', () => {
    const r = convertFormValues(
      valid({
        items: [
          { productId: 1, quantity: '0', unitPrice: 'abc', discountAmount: '0,00', vatRate: 20 },
          { productId: 1, quantity: '1,5', unitPrice: '10', discountAmount: '0,00', vatRate: 20 }
        ]
      })
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.fieldErrors['items.0.quantity']).toBe('Miktar en az 1 olmalı')
      expect(r.fieldErrors['items.0.unitPrice']).toMatch(/geçerli bir tutar/)
      expect(r.fieldErrors['items.1.quantity']).toBeDefined()
      expect(r.fieldErrors['items.1.unitPrice']).toBeUndefined()
    }
  })

  it('geçersiz tarih ve vade < fatura tarihi hata verir', () => {
    const bad = convertFormValues(valid({ issueDate: '31.02.2026', dueDate: 'yarın' }))
    expect(bad).toMatchObject({ ok: false })
    if (!bad.ok) {
      expect(bad.fieldErrors.issueDate).toMatch(/Fatura tarihi geçerli/)
      expect(bad.fieldErrors.dueDate).toMatch(/Vade tarihi geçerli/)
    }
    const early = convertFormValues(valid({ dueDate: '05.11.2026' }))
    expect(early).toMatchObject({
      ok: false,
      fieldErrors: { dueDate: 'Vade tarihi fatura tarihinden önce olamaz' }
    })
  })

  it('fatura numarasında geçersiz karakter hata verir; boş numara geçer', () => {
    expect(convertFormValues(valid({ invoiceNumber: 'A/1' }))).toMatchObject({
      ok: false,
      fieldErrors: {
        invoiceNumber: expect.stringMatching(/yalnızca harf, rakam ve tire/) as string
      }
    })
    expect(convertFormValues(valid({ invoiceNumber: '' })).ok).toBe(true)
  })

  it('kalem yoksa items hatası verir', () => {
    expect(convertFormValues(valid({ items: [] }))).toMatchObject({
      ok: false,
      fieldErrors: { items: 'En az bir kalem ekleyin' }
    })
  })

  it('çok büyük kalem tutarı birim fiyat altında hata verir', () => {
    const r = convertFormValues(
      valid({
        items: [
          {
            productId: 1,
            quantity: '9999999',
            unitPrice: '99.999.999.999,99',
            discountAmount: '0,00',
            vatRate: 20
          }
        ]
      })
    )
    expect(r).toMatchObject({
      ok: false,
      fieldErrors: { 'items.0.unitPrice': 'Kalem tutarı çok büyük' }
    })
  })
})

describe('sunucu hataları', () => {
  it('forma bağlanabilen alanları ilk mesajla ayıklar', () => {
    expect(
      serverFieldErrors({
        invoiceNumber: ['Bu numara kullanılıyor', 'ikinci'],
        'items.1.productId': ['Ürün pasif'],
        accountPartyId: ['Cari seçin'],
        bilinmeyen: ['x']
      })
    ).toEqual({
      invoiceNumber: 'Bu numara kullanılıyor',
      'items.1.productId': 'Ürün pasif',
      accountPartyId: 'Cari seçin'
    })
    expect(serverFieldErrors(undefined)).toEqual({})
  })

  it('satır silinince sonraki satırların hataları kayar, silinenin hatası düşer', () => {
    expect(
      errorsAfterRemoving(
        {
          'items.0.quantity': 'a',
          'items.1.quantity': 'b',
          'items.2.unitPrice': 'c',
          accountPartyId: 'd'
        },
        1
      )
    ).toEqual({ 'items.0.quantity': 'a', 'items.1.unitPrice': 'c', accountPartyId: 'd' })
  })
})

describe('successMessage', () => {
  it('numara varsa numarayla, yoksa genel', () => {
    expect(successMessage('SAT-2026-0001')).toBe('SAT-2026-0001 numaralı fatura oluşturuldu')
    expect(successMessage(null)).toBe('Fatura oluşturuldu')
    expect(successMessage('SAT-2026-0001', 'edit')).toBe('SAT-2026-0001 numaralı fatura onaylandı')
  })
})

describe('iskonto', () => {
  const line = { productId: 1, quantity: '2', unitPrice: '100,00', vatRate: 20 }

  it('iskonto metni TL den kuruşa çevrilir', () => {
    expect(parseDiscount('12,50')).toBe(1_250)
    expect(parseDiscount('')).toBe(0)
    expect(parseDiscount('-1')).toBeNull()
    expect(parseDiscount('abc')).toBeNull()
  })

  it('canlı toplam kalem ve genel iskontoyu yansıtır', () => {
    const t = liveTotals([{ ...line, discountAmount: '50,00' }], '30,00')
    // 200 - 50 - 30 = 120 matrah; %20 KDV = 24
    expect(t).toMatchObject({
      grossTotal: 20_000,
      discountTotal: 8_000,
      subtotal: 12_000,
      vatTotal: 2_400,
      grandTotal: 14_400
    })
    expect(t.lines).toEqual([14_400])
  })

  it('canlı toplam sunucu hesabıyla aynıdır', () => {
    const t = liveTotals(
      [
        { ...line, quantity: '1', unitPrice: '100,00', discountAmount: '0,00' },
        { ...line, quantity: '1', unitPrice: '50,00', vatRate: 10, discountAmount: '0,00' }
      ],
      '30,00'
    )
    expect(t).toMatchObject({ subtotal: 12_000, vatTotal: 2_000, grandTotal: 14_000 })
  })

  it('aşan veya geçersiz iskonto canlı gösterimde 0 sayılır', () => {
    const over = liveTotals([{ ...line, discountAmount: '999,00' }], '999,00')
    expect(over).toMatchObject({ discountTotal: 0, grandTotal: 24_000 })
    const bad = liveTotals([{ ...line, discountAmount: 'abc' }], 'xyz')
    expect(bad.discountTotal).toBe(0)
  })

  it('formu iskontolarla şema girdisine çevirir', () => {
    const r = convertFormValues(
      valid({
        discountTotal: '10,00',
        items: [{ ...line, discountAmount: '25,50' }]
      })
    )
    expect(r).toMatchObject({
      ok: true,
      input: {
        discountTotal: 1_000,
        items: [{ discountAmount: 2_550, unitPrice: 10_000, quantity: 2 }]
      }
    })
  })

  it('geçersiz iskonto metni alan altında hata verir', () => {
    const r = convertFormValues(
      valid({ discountTotal: 'abc', items: [{ ...line, discountAmount: '-5' }] })
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.fieldErrors.discountTotal).toMatch(/Genel iskonto geçerli bir tutar/)
      expect(r.fieldErrors['items.0.discountAmount']).toMatch(/Kalem iskontosu geçerli bir tutar/)
    }
  })

  it('kalem iskontosu kalem tutarını, genel iskonto toplamı aşarsa hata verir', () => {
    expect(
      convertFormValues(valid({ items: [{ ...line, discountAmount: '200,01' }] }))
    ).toMatchObject({
      ok: false,
      fieldErrors: { 'items.0.discountAmount': 'Kalem iskontosu kalem tutarını aşamaz' }
    })
    expect(
      convertFormValues(
        valid({ discountTotal: '200,01', items: [{ ...line, discountAmount: '0,00' }] })
      )
    ).toMatchObject({
      ok: false,
      fieldErrors: { discountTotal: 'Genel iskonto kalemlerin toplamını aşamaz' }
    })
  })

  it('sunucudan gelen iskonto hataları forma bağlanır', () => {
    expect(serverFieldErrors({ discountTotal: ['x'], 'items.0.discountAmount': ['y'] })).toEqual({
      discountTotal: 'x',
      'items.0.discountAmount': 'y'
    })
  })
})

describe('stok yetersizliği hataları', () => {
  it('sunucunun kalem miktarı hatası forma bağlanır', () => {
    const message = 'Stok yetersiz. Mevcut stok: 5 ADET, istenen: 10 ADET.'
    expect(serverFieldErrors({ 'items.0.quantity': [message] })).toEqual({
      'items.0.quantity': message
    })
  })
})

describe('taslak düzenleme modeli', () => {
  const detail: InvoiceDetail = {
    id: 5,
    invoiceNumber: null,
    isReturn: false,
    sourceInvoiceId: null,
    sourceInvoiceNumber: null,
    returnedAmount: 0,
    type: 'PURCHASE',
    accountPartyId: 4,
    accountPartyName: 'Tedarikçi',
    issueDate: '2026-02-01',
    dueDate: '2026-03-01',
    subtotal: 0,
    vatTotal: 0,
    discountTotal: 500,
    grandTotal: 0,
    remainingAmount: null,
    status: 'DRAFT',
    description: null,
    isActive: true,
    createdAt: '',
    updatedAt: '',
    items: [
      {
        id: 1,
        invoiceId: 5,
        productId: 9,
        productName: 'Kalem',
        quantity: 3,
        unitPrice: 125_050,
        vatRate: 10,
        sourceItemId: null,
        returnedQuantity: 0,
        discountAmount: 1_000,
        vatAmount: 0,
        lineTotal: 0
      }
    ]
  }

  it('toFormValues kayıtlı taslağı form metinlerine çevirir', () => {
    expect(toFormValues(detail)).toEqual({
      type: 'PURCHASE',
      accountPartyId: 4,
      issueDate: '01.02.2026',
      dueDate: '01.03.2026',
      invoiceNumber: '',
      description: '',
      discountTotal: '5,00',
      items: [
        { productId: 9, quantity: '3', unitPrice: '1.250,50', discountAmount: '10,00', vatRate: 10 }
      ]
    })
  })

  it('doldurulan form değerleri sunucu girdisine geri çevrilir (gidiş-dönüş)', () => {
    const result = convertFormValues(toFormValues(detail))
    expect(result).toMatchObject({
      ok: true,
      input: {
        issueDate: '2026-02-01',
        dueDate: '2026-03-01',
        discountTotal: 500,
        items: [{ productId: 9, quantity: 3, unitPrice: 125_050, discountAmount: 1_000 }]
      }
    })
  })

  it('valuesFor hedefe göre başlangıç değerini seçer; başlık ve bildirim ayrışır', () => {
    expect(valuesFor({ mode: 'edit', invoice: detail }).accountPartyId).toBe(4)
    expect(valuesFor({ mode: 'create' }).accountPartyId).toBeNull()
    expect(formTitle({ mode: 'edit', invoice: detail })).toBe('Taslak faturayı düzenle')
    expect(formTitle()).toBe('Yeni fatura')
    expect(
      formTitle({ mode: 'create', type: 'PURCHASE', accountPartyId: 3, accountPartyName: 'Acme' })
    ).toBe('Yeni alış faturası: Acme')
    expect(isPartyLocked({ mode: 'create', type: 'SALES', accountPartyId: 3 })).toBe(true)
    expect(isPartyLocked({ mode: 'create' })).toBe(false)
    expect(isPartyLocked({ mode: 'edit', invoice: detail })).toBe(false)
    expect(draftSuccessMessage('create')).toBe('Taslak fatura kaydedildi')
    expect(draftSuccessMessage('edit')).toBe('Taslak fatura güncellendi')
  })
})

describe('productDefaults liste fiyatı (S7-A5.3)', () => {
  const product = { salePrice: 10_000, purchasePrice: 6_000, vatRate: 20 as const }
  it('satışta liste fiyatı kart fiyatının yerine önerilir; alışta kullanılmaz', () => {
    expect(productDefaults('SALES', product, 9_000).unitPrice).toBe('90,00')
    expect(productDefaults('SALES', product, null).unitPrice).toBe('100,00')
    expect(productDefaults('SALES', product).unitPrice).toBe('100,00')
    expect(productDefaults('PURCHASE', product, 9_000).unitPrice).toBe('60,00')
  })
})
