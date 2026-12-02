import { z } from 'zod'

export const QUICK_SALE_METHODS = ['CASH', 'CARD', 'CREDIT'] as const
export type QuickSaleMethod = (typeof QUICK_SALE_METHODS)[number]

export const QUICK_SALE_METHOD_LABELS: Record<QuickSaleMethod, string> = {
  CASH: 'Nakit',
  CARD: 'Kart',
  CREDIT: 'Veresiye'
}

/** Perakende satışların kullandığı otomatik cari kodu. */
export const RETAIL_PARTY_CODE = 'PERAKENDE'
export const RETAIL_PARTY_NAME = 'Perakende müşteri'

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)

/**
 * Hızlı satış girdisi. Fiyat ve KDV istemciden alınmaz: sunucu ürün kartından okur.
 * Nakit ve kartta hesap zorunludur; veresiyede cari zorunludur.
 */
export const quickSaleInputSchema = z
  .strictObject({
    items: z
      .array(
        z.strictObject({
          productId: idSchema('Ürün seçin'),
          quantity: z
            .number({ error: 'Miktar sayı olmalı' })
            .int('Miktar tam sayı olmalı')
            .min(1, 'Miktar en az 1 olmalı')
            .max(9999, 'Miktar çok büyük')
        })
      )
      .min(1, 'Sepete en az bir ürün ekleyin')
      .max(200, 'En fazla 200 kalem satılabilir'),
    method: z.enum(QUICK_SALE_METHODS, { error: 'Ödeme yöntemini seçin' }),
    cashAccountId: idSchema('Kasa veya banka hesabı seçin').nullable().default(null),
    accountPartyId: idSchema('Cari seçin').nullable().default(null)
  })
  .superRefine((v, ctx) => {
    if (v.method !== 'CREDIT' && v.cashAccountId === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['cashAccountId'],
        message: v.method === 'CASH' ? 'Kasa hesabı seçin' : 'Banka hesabı seçin'
      })
    }
    if (v.method === 'CREDIT' && v.accountPartyId === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountPartyId'],
        message: 'Veresiye satış için cari seçin'
      })
    }
  })

export type QuickSaleInput = z.output<typeof quickSaleInputSchema>

export const quickSaleResultSchema = z.object({
  invoiceId: z.number().int().positive(),
  invoiceNumber: z.string(),
  grandTotal: z.number().int(),
  method: z.enum(QUICK_SALE_METHODS)
})
export type QuickSaleResult = z.output<typeof quickSaleResultSchema>
