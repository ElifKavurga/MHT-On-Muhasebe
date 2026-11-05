import { describe, expect, it } from 'vitest'
import type { ProductRecord } from '@shared/types/product'
import {
  EMPTY_PRODUCT_FORM_VALUES,
  codeHint,
  convertFormValues,
  formTitle,
  serverFieldErrors,
  successMessage,
  toFormValues,
  unitOptions
} from './product-form-model'

const record: ProductRecord = {
  id: 7,
  code: 'STK-0007',
  name: 'Çelik Kalem',
  barcode: '8690000000017',
  unit: 'KG',
  vatRate: 10,
  purchasePrice: 125_050,
  salePrice: 200_000,
  stockQuantity: 999,
  criticalStockLevel: 5,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

const valid = { ...EMPTY_PRODUCT_FORM_VALUES, name: 'Kalem' }

describe('toFormValues', () => {
  it('ekleme modunda boş form verir (ADET, KDV 20)', () => {
    expect(toFormValues({ mode: 'create' })).toEqual(EMPTY_PRODUCT_FORM_VALUES)
    expect(EMPTY_PRODUCT_FORM_VALUES).toMatchObject({ unit: 'ADET', vatRate: 20 })
  })

  it('düzenleme modunda kaydı doldurur; fiyatlar TL metni olur', () => {
    expect(toFormValues({ mode: 'edit', record })).toEqual({
      code: 'STK-0007',
      name: 'Çelik Kalem',
      barcode: '8690000000017',
      unit: 'KG',
      vatRate: 10,
      purchasePrice: '1.250,50',
      salePrice: '2.000,00',
      criticalStockLevel: '5'
    })
  })

  it('null alanlar boş metin olur; stok miktarı forma alınmaz', () => {
    const values = toFormValues({ mode: 'edit', record: { ...record, code: null, barcode: null } })
    expect(values).toMatchObject({ code: '', barcode: '' })
    expect(values).not.toHaveProperty('stockQuantity')
  })

  it('değiştirilmeden dönüştürülünce aynı kuruş değerlerini verir', () => {
    const result = convertFormValues(toFormValues({ mode: 'edit', record }))
    expect(result.ok && result.input).toMatchObject({
      purchasePrice: 125_050,
      salePrice: 200_000,
      vatRate: 10,
      unit: 'KG'
    })
  })
})

describe('mod metinleri', () => {
  it('ekleme ve düzenleme için başlık, kod ipucu ve bildirim farklıdır', () => {
    const edit = { mode: 'edit', record } as const
    expect(formTitle({ mode: 'create' })).toBe('Yeni ürün/stok')
    expect(formTitle(edit)).toBe('Ürün düzenle')
    expect(codeHint({ mode: 'create' })).toContain('otomatik')
    expect(codeHint(edit)).toContain('korunur')
    expect(successMessage({ mode: 'create' })).toBe('Ürün eklendi')
    expect(successMessage(edit)).toBe('Ürün güncellendi')
  })
})

describe('unitOptions', () => {
  it('sık kullanılan birimleri verir', () => {
    expect(unitOptions('ADET').map((o) => o.value)).toEqual([
      'ADET',
      'KG',
      'GR',
      'LT',
      'METRE',
      'PAKET',
      'KOLİ'
    ])
  })

  it('kayıttaki özel birim listede yoksa eklenir', () => {
    expect(unitOptions('DÜZİNE').map((o) => o.value)).toContain('DÜZİNE')
  })
})

describe('convertFormValues', () => {
  it('fiyatları TL metninden tam sayı kuruşa çevirir', () => {
    const cases: [string, number][] = [
      ['1.250,50', 125_050],
      ['12,5', 1250],
      ['12', 1200],
      ['₺ 0,99', 99],
      ['', 0]
    ]
    for (const [text, cents] of cases) {
      const result = convertFormValues({ ...valid, purchasePrice: text, salePrice: text })
      expect(result.ok && result.input.purchasePrice).toBe(cents)
      expect(result.ok && result.input.salePrice).toBe(cents)
    }
  })

  it('geçersiz veya negatif tutarı alan hatasıyla reddeder', () => {
    for (const text of ['abc', '12.50', '-5,00']) {
      const result = convertFormValues({ ...valid, purchasePrice: text, salePrice: text })
      expect(result.ok).toBe(false)
      expect(!result.ok && result.fieldErrors.purchasePrice).toBeDefined()
      expect(!result.ok && result.fieldErrors.salePrice).toBeDefined()
    }
    const bad = convertFormValues({ ...valid, salePrice: 'abc' })
    expect(!bad.ok && bad.fieldErrors.salePrice).toBe(
      'Satış fiyatı geçerli bir tutar olmalı; örnek: 1.250,50'
    )
  })

  it('kritik stok seviyesini sayıya çevirir; boş 0 sayılır, geçersiz reddedilir', () => {
    const ok = convertFormValues({ ...valid, criticalStockLevel: '15' })
    expect(ok.ok && ok.input.criticalStockLevel).toBe(15)
    const empty = convertFormValues({ ...valid, criticalStockLevel: '' })
    expect(empty.ok && empty.input.criticalStockLevel).toBe(0)
    for (const text of ['1,5', '-2', 'x']) {
      const bad = convertFormValues({ ...valid, criticalStockLevel: text })
      expect(!bad.ok && bad.fieldErrors.criticalStockLevel).toBe(
        'Kritik stok seviyesi tam sayı olmalı'
      )
    }
  })

  it('şema hatalarını Türkçe ve alan bazında verir', () => {
    const result = convertFormValues({
      ...valid,
      name: 'K',
      barcode: 'ab',
      code: 'stk 1',
      unit: '  ',
      vatRate: 18 as never
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.fieldErrors.name).toBe('Ürün adı en az 2 karakter olmalı')
      expect(result.fieldErrors.barcode).toContain('en az 4 karakter')
      expect(result.fieldErrors.code).toContain('harf, rakam ve tire')
      expect(result.fieldErrors.unit).toBe('Birim boş olamaz')
      expect(result.fieldErrors.vatRate).toContain('KDV oranı')
    }
  })

  it('geçerli formda girdi stok miktarı içermez', () => {
    const result = convertFormValues({ ...valid, code: 'stk-1' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.input).not.toHaveProperty('stockQuantity')
      expect(Object.keys(result.input).sort()).toEqual(
        Object.keys(EMPTY_PRODUCT_FORM_VALUES).sort()
      )
    }
  })
})

describe('serverFieldErrors', () => {
  it('forma ait alanların ilk mesajını alır, bilinmeyen anahtarları atar', () => {
    expect(
      serverFieldErrors({
        barcode: ['Bu barkod başka bir üründe kullanılıyor', 'ikinci'],
        code: ['Bu stok kodu kullanılıyor'],
        _: ['genel'],
        x: ['y']
      })
    ).toEqual({
      barcode: 'Bu barkod başka bir üründe kullanılıyor',
      code: 'Bu stok kodu kullanılıyor'
    })
    expect(serverFieldErrors(undefined)).toEqual({})
  })
})
