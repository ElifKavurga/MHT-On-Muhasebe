import { z } from 'zod'

const id = (message: string) => z.number({ error: message }).int(message).positive(message)
/** Kuruş cinsinden fiyat; kayan nokta ve negatif kabul edilmez. */
const price = z
  .number({ error: 'Fiyat sayı olmalı' })
  .int('Fiyat tam sayı kuruş olmalı')
  .nonnegative('Fiyat negatif olamaz')
  .max(Number.MAX_SAFE_INTEGER, 'Fiyat çok büyük')

export const PRICE_LIST_MAX_ITEMS = 1000

/** Liste kaydı: ad, aktiflik, ürün fiyatları ve bağlı cariler (tam değiştirme). */
export const priceListInputSchema = z.strictObject({
  id: id('Liste kimliği geçersiz').optional(),
  name: z
    .string({ error: 'Liste adını girin' })
    .trim()
    .min(2, 'Liste adı en az 2 karakter olmalı')
    .max(60, 'Liste adı en fazla 60 karakter olmalı'),
  isActive: z.boolean().default(true),
  items: z
    .array(z.strictObject({ productId: id('Ürün kimliği geçersiz'), price }))
    .max(PRICE_LIST_MAX_ITEMS, `Bir listede en fazla ${String(PRICE_LIST_MAX_ITEMS)} ürün olabilir`)
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, {
      message: 'Aynı ürün listede bir kez yer alabilir'
    }),
  partyIds: z.array(id('Cari kimliği geçersiz')).max(2000)
})
export type PriceListInput = z.output<typeof priceListInputSchema>

export const priceListSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  isActive: z.boolean(),
  itemCount: z.number().int(),
  partyCount: z.number().int()
})
export const priceListListResponseSchema = z.object({ items: z.array(priceListSummarySchema) })

export const priceListDetailSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  isActive: z.boolean(),
  items: z.array(
    z.object({
      productId: z.number().int(),
      code: z.string().nullable(),
      name: z.string(),
      unit: z.string(),
      price: z.number().int(),
      /** Ürünün kart satış fiyatı (karşılaştırma için). */
      cardPrice: z.number().int()
    })
  ),
  parties: z.array(z.object({ id: z.number().int(), name: z.string() }))
})
export type PriceListDetail = z.output<typeof priceListDetailSchema>

export const priceListGetRequestSchema = z.strictObject({ id: id('Liste kimliği geçersiz') })

/** Faturada öneri: carinin bağlı (aktif) listesindeki fiyatlar; liste yoksa boş. */
export const partyPricesRequestSchema = z.strictObject({
  accountPartyId: id('Cari kimliği geçersiz')
})
export const partyPricesResponseSchema = z.object({
  priceListId: z.number().int().nullable(),
  name: z.string().nullable(),
  prices: z.array(z.object({ productId: z.number().int(), price: z.number().int() }))
})

export const BULK_MODES = ['percent', 'amount'] as const
export const BULK_ROUNDINGS = ['kurus', 'lira'] as const

/**
 * Toplu fiyat güncelleme. Hedef: ürün kart satış fiyatı veya bir liste. `value`: yüzde için
 * yüzde × 100 (örn. %10,5 → 1050; eksi = indirim), tutar için kuruş (eksi = azaltma).
 * `apply: false` yalnızca önizleme döner, hiçbir şey yazmaz.
 */
export const bulkPriceRequestSchema = z.strictObject({
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('card') }),
    z.strictObject({ kind: z.literal('list'), priceListId: id('Liste kimliği geçersiz') })
  ]),
  productIds: z
    .array(id('Ürün kimliği geçersiz'))
    .min(1, 'En az bir ürün seçin')
    .max(2000, 'En fazla 2000 ürün seçilebilir'),
  mode: z.enum(BULK_MODES, { error: 'Yüzde veya tutar seçin' }),
  value: z
    .number({ error: 'Değer sayı olmalı' })
    .int('Değer tam sayı olmalı')
    .min(-1_000_000_000_000, 'Değer çok küçük')
    .max(1_000_000_000_000, 'Değer çok büyük'),
  rounding: z.enum(BULK_ROUNDINGS).default('kurus'),
  apply: z.boolean().default(false)
})
export type BulkPriceRequest = z.output<typeof bulkPriceRequestSchema>

export const bulkPriceResponseSchema = z.object({
  applied: z.boolean(),
  rows: z.array(
    z.object({
      productId: z.number().int(),
      name: z.string(),
      oldPrice: z.number().int(),
      newPrice: z.number().int()
    })
  )
})
export type BulkPriceResponse = z.output<typeof bulkPriceResponseSchema>
