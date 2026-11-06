import { z } from 'zod'
import { STOCK_MOVEMENT_TYPES } from '../types/invoice'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './account-party'

const isoDate = (label: string) =>
  z
    .string({ error: `${label} seçin` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} geçerli bir tarih olmalı (YYYY-AA-GG)`)

/** Stok hareketi satırı: ürün adı ve (varsa) fatura numarasıyla birlikte. */
export const stockMovementRecordSchema = z.object({
  id: z.number().int().positive(),
  productId: z.number().int().positive(),
  productName: z.string(),
  invoiceId: z.number().int().positive().nullable(),
  invoiceNumber: z.string().nullable(),
  type: z.enum(STOCK_MOVEMENT_TYPES),
  quantity: z.number().int(),
  unitPrice: z.number().int(),
  date: z.string(),
  description: z.string().nullable(),
  createdAt: z.string()
})

/** Liste isteği: ürün, hareket türü, tarih aralığı (dahil) ve sayfalama. Yeni hareket önce gelir. */
export const stockMovementListRequestSchema = z
  .strictObject({
    productId: z.number().int().positive().optional(),
    type: z.enum(STOCK_MOVEMENT_TYPES).optional(),
    dateFrom: isoDate('Başlangıç tarihi').optional(),
    dateTo: isoDate('Bitiş tarihi').optional(),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
  })
  .refine((v) => v.dateFrom === undefined || v.dateTo === undefined || v.dateFrom <= v.dateTo, {
    path: ['dateTo'],
    error: 'Bitiş tarihi başlangıç tarihinden önce olamaz'
  })

export const stockMovementListResponseSchema = z.object({
  items: z.array(stockMovementRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

export type StockMovementItem = z.output<typeof stockMovementRecordSchema>
