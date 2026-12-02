import { z } from 'zod'
import { DEFAULT_UNIT, DEFAULT_VAT_RATE, VAT_RATES } from '../types/product'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, cents } from './account-party'
import { optionalWith } from './company'

const vatRateSchema = z
  .number({ error: 'KDV oranı sayı olmalı' })
  .refine((v): v is (typeof VAT_RATES)[number] => (VAT_RATES as readonly number[]).includes(v), {
    error: `KDV oranı ${VAT_RATES.map(String).join(', ')} değerlerinden biri olmalı`
  })

/** Ürün ekleme ve güncelleme girdisi. Stok miktarı girdide yoktur; hareketlerle oluşur. */
export const productInputSchema = z.strictObject({
  code: optionalWith(
    z.string().trim().max(20, 'Stok kodu en fazla 20 karakter olmalı'),
    (v) => /^[A-Za-z0-9-]+$/.test(v),
    'Stok kodu yalnızca harf, rakam ve tire içerebilir; boş bırakırsanız otomatik verilir'
  ).default(''),
  name: z
    .string()
    .trim()
    .min(2, 'Ürün adı en az 2 karakter olmalı')
    .max(120, 'Ürün adı en fazla 120 karakter olmalı'),
  barcode: optionalWith(
    z.string().trim().max(32, 'Barkod en fazla 32 karakter olmalı'),
    (v) => /^[A-Za-z0-9-]{4,32}$/.test(v),
    'Barkod en az 4 karakter olmalı; yalnızca harf, rakam ve tire içerebilir'
  ).default(''),
  unit: z
    .string()
    .trim()
    .min(1, 'Birim boş olamaz')
    .max(20, 'Birim en fazla 20 karakter olmalı')
    .default(DEFAULT_UNIT),
  vatRate: vatRateSchema.default(DEFAULT_VAT_RATE),
  purchasePrice: cents('Alış fiyatı').default(0),
  salePrice: cents('Satış fiyatı').default(0),
  criticalStockLevel: z
    .number({ error: 'Kritik stok seviyesi sayı olmalı' })
    .int('Kritik stok seviyesi tam sayı olmalı')
    .min(0, 'Kritik stok seviyesi negatif olamaz')
    .default(0)
})

export type ProductInput = z.output<typeof productInputSchema>
export type ProductFormInput = z.input<typeof productInputSchema>

export const EMPTY_PRODUCT_FORM: ProductFormInput = {
  code: '',
  name: '',
  barcode: '',
  unit: DEFAULT_UNIT,
  vatRate: DEFAULT_VAT_RATE,
  purchasePrice: 0,
  salePrice: 0,
  criticalStockLevel: 0
}

/** Ürün kaydı (yanıt). Fiyatlar tam sayı kuruştur. */
export const productRecordSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().nullable(),
  name: z.string(),
  barcode: z.string().nullable(),
  unit: z.string(),
  vatRate: vatRateSchema,
  purchasePrice: z.number().int(),
  salePrice: z.number().int(),
  stockQuantity: z.number().int(),
  criticalStockLevel: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
})

/** Liste isteği: arama (ad, kod, barkod), birim, aktiflik ve sayfalama. `isActive` verilmezse yalnızca aktifler gelir. */
export const productListRequestSchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  isActive: z.union([z.boolean(), z.literal('all')]).default(true),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export const productListResponseSchema = z.object({
  items: z.array(productRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

/** Hızlı satışta okutulan barkod veya yazılan stok kodu (tam eşleşme). */
export const productLookupRequestSchema = z.strictObject({
  code: z
    .string({ error: 'Barkod veya stok kodunu girin' })
    .trim()
    .min(1, 'Barkod veya stok kodunu girin')
    .max(60, 'Barkod veya stok kodu en fazla 60 karakter olmalı')
})

export const productIdRequestSchema = z.strictObject({ id: z.number().int().positive() })

/** Güncelleme: kimlik ve ürün alanları; stok miktarı kabul edilmez. */
export const productUpdateRequestSchema = productInputSchema.extend({
  id: z.number().int().positive()
})
