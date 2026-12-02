import { z } from 'zod'
import { INVOICE_STATUSES, INVOICE_TYPES } from '../types/invoice'
import { VAT_RATES } from '../types/product'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, cents } from './account-party'

const isoDate = (label: string) =>
  z
    .string({ error: `${label} seçin` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} geçerli bir tarih olmalı (YYYY-AA-GG)`)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`)
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
    }, `${label} geçerli bir tarih olmalı`)

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)

/**
 * Fatura kalemi girdisi. Satır tutarı, KDV tutarı ve toplamlar girdide yoktur; sunucuda
 * miktar, birim fiyat ve KDV oranından türetilir. Fazladan alan reddedilir.
 */
export const invoiceItemInputSchema = z.strictObject({
  productId: idSchema('Ürün seçin'),
  quantity: z
    .number({ error: 'Miktar sayı olmalı' })
    .int('Miktar tam sayı olmalı')
    .min(1, 'Miktar en az 1 olmalı')
    .max(1_000_000, 'Miktar çok büyük'),
  unitPrice: cents('Birim fiyat'),
  /** Kalem iskontosu (kuruş); kalem tutarını aşamaz (sunucuda denetlenir). */
  discountAmount: cents('Kalem iskontosu').default(0),
  vatRate: z
    .number({ error: 'KDV oranı sayı olmalı' })
    .refine((v) => (VAT_RATES as readonly number[]).includes(v), {
      error: `KDV oranı ${VAT_RATES.map(String).join(', ')} değerlerinden biri olmalı`
    })
})

/** Fatura girdisi. subtotal, vatTotal ve grandTotal girdide yoktur (discountTotal genel iskontodur, girdidir); kalemlerden türetilir. */
const invoiceInputObject = z.strictObject({
  /** Boş bırakılırsa servis `SAT-2026-0001` / `ALS-2026-0001` biçiminde numara verir. */
  invoiceNumber: z
    .string()
    .trim()
    .max(30, 'Fatura numarası en fazla 30 karakter olmalı')
    .refine(
      (v) => v === '' || /^[A-Za-z0-9-]+$/.test(v),
      'Fatura numarası yalnızca harf, rakam ve tire içerebilir; boş bırakırsanız otomatik verilir'
    )
    .default(''),
  type: z.enum(INVOICE_TYPES, { error: 'Fatura türünü seçin (satış veya alış)' }),
  accountPartyId: idSchema('Cari seçin'),
  issueDate: isoDate('Fatura tarihi'),
  dueDate: isoDate('Vade tarihi').nullable().default(null),
  description: z.string().trim().max(300, 'Açıklama en fazla 300 karakter olmalı').default(''),
  /** Genel iskonto (kuruş); kalemlerin iskontolu toplamını aşamaz (sunucuda denetlenir). */
  discountTotal: cents('Genel iskonto').default(0),
  items: z
    .array(invoiceItemInputSchema)
    .min(1, 'En az bir kalem ekleyin')
    .max(200, 'En fazla 200 kalem eklenebilir')
})

const dueDateRule = {
  path: ['dueDate'],
  error: 'Vade tarihi fatura tarihinden önce olamaz'
}
const dueDateOk = (v: { dueDate: string | null; issueDate: string }): boolean =>
  v.dueDate === null || v.dueDate >= v.issueDate

export const invoiceInputSchema = invoiceInputObject.refine(dueDateOk, dueDateRule)

/** Taslak güncelleme: taslağın kimliği + fatura girdisi (aynı doğrulama). */
export const invoiceDraftUpdateSchema = invoiceInputObject
  .extend({ id: idSchema('Taslak seçin') })
  .refine(dueDateOk, dueDateRule)
export type InvoiceDraftUpdateInput = z.output<typeof invoiceDraftUpdateSchema>

export type InvoiceItemInput = z.output<typeof invoiceItemInputSchema>
export type InvoiceInput = z.output<typeof invoiceInputSchema>
export type InvoiceFormInput = z.input<typeof invoiceInputSchema>

export const invoiceItemRecordSchema = z.object({
  id: z.number().int().positive(),
  invoiceId: z.number().int().positive(),
  productId: z.number().int().positive(),
  productName: z.string(),
  quantity: z.number().int(),
  unitPrice: z.number().int(),
  vatRate: z.number().int(),
  discountAmount: z.number().int(),
  vatAmount: z.number().int(),
  lineTotal: z.number().int(),
  /** İade kaleminde kaynak fatura kalemi. */
  sourceItemId: z.number().int().nullable(),
  /** Onaylı iadeler toplamı (yalnızca kaynak faturada anlamlı); iade hakkı = quantity - returnedQuantity. */
  returnedQuantity: z.number().int()
})

export const invoiceRecordSchema = z.object({
  id: z.number().int().positive(),
  invoiceNumber: z.string().nullable(),
  type: z.enum(INVOICE_TYPES),
  accountPartyId: z.number().int().positive(),
  accountPartyName: z.string(),
  issueDate: z.string(),
  dueDate: z.string().nullable(),
  subtotal: z.number().int(),
  vatTotal: z.number().int(),
  discountTotal: z.number().int(),
  grandTotal: z.number().int(),
  /** Tahsil/ödenmemiş tutar (kuruş); yalnızca onaylı faturada dolu, taslak ve iptalde `null`. */
  remainingAmount: z.number().int().nullable(),
  status: z.enum(INVOICE_STATUSES),
  description: z.string().nullable(),
  /** İade faturası mı; öyleyse kaynak fatura (iade tutarları pozitiftir, etkisi ters yöndedir). */
  isReturn: z.boolean(),
  sourceInvoiceId: z.number().int().nullable(),
  sourceInvoiceNumber: z.string().nullable(),
  /** Bu faturaya kesilmiş onaylı iadelerin toplamı (kuruş); iade faturasında 0. */
  returnedAmount: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
})

export const invoiceDetailSchema = invoiceRecordSchema.extend({
  items: z.array(invoiceItemRecordSchema)
})

/** Liste isteği: arama (fatura no, cari adı), tür, durum, tarih aralığı (dahil) ve sayfalama. */
export const invoiceListRequestSchema = z
  .strictObject({
    search: z.string().trim().max(120).optional(),
    type: z.enum(INVOICE_TYPES).optional(),
    status: z.enum(INVOICE_STATUSES).optional(),
    accountPartyId: z.number().int().positive().optional(),
    dateFrom: isoDate('Başlangıç tarihi').optional(),
    dateTo: isoDate('Bitiş tarihi').optional(),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
  })
  .refine((v) => v.dateFrom === undefined || v.dateTo === undefined || v.dateFrom <= v.dateTo, {
    path: ['dateTo'],
    error: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

export const invoiceListResponseSchema = z.object({
  items: z.array(invoiceRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

/**
 * İade faturası girdisi: kaynak fatura ve iade edilecek kalemler (kaynak kalem + miktar). Fiyat, KDV
 * ve iskonto kaynaktan alınır; toplamlar sunucuda kaynak kalem tutarlarından orantılı türetilir.
 */
export const invoiceReturnInputSchema = z.strictObject({
  sourceInvoiceId: idSchema('Kaynak faturayı seçin'),
  issueDate: isoDate('İade tarihi'),
  description: z.string().trim().max(300, 'Açıklama en fazla 300 karakter olmalı').default(''),
  items: z
    .array(
      z.strictObject({
        sourceItemId: idSchema('Kaynak kalemi seçin'),
        quantity: z
          .number({ error: 'İade miktarı sayı olmalı' })
          .int('İade miktarı tam sayı olmalı')
          .min(1, 'İade miktarı en az 1 olmalı')
      })
    )
    .min(1, 'En az bir kalem için iade miktarı girin')
    .max(200)
})

export const invoiceIdRequestSchema = z.strictObject({ id: z.number().int().positive() })

export type InvoiceListItem = z.output<typeof invoiceRecordSchema>
export type InvoiceDetail = z.output<typeof invoiceDetailSchema>
export type InvoiceReturnInput = z.output<typeof invoiceReturnInputSchema>
