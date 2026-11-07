import { z } from 'zod'
import { ACCOUNT_MOVEMENT_TYPES } from '../types/account-movement'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, accountPartyRecordSchema } from './account-party'

/** Ekstre satırı. `runningBalance` = borç - alacak, o satır dahil (pozitif: cari borçlu). */
export const accountMovementRecordSchema = z.object({
  id: z.number().int().positive(),
  accountPartyId: z.number().int().positive(),
  invoiceId: z.number().int().positive().nullable(),
  invoiceNumber: z.string().nullable(),
  cashAccountId: z.number().int().positive().nullable(),
  movementType: z.enum(ACCOUNT_MOVEMENT_TYPES),
  debitAmount: z.number().int(),
  creditAmount: z.number().int(),
  runningBalance: z.number().int(),
  date: z.string(),
  description: z.string().nullable(),
  createdAt: z.string()
})

/** Liste isteği: cari ve sayfalama. Yeni hareket önce gelir. */
export const accountMovementListRequestSchema = z.strictObject({
  accountPartyId: z.number().int().positive(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export const accountMovementListResponseSchema = z.object({
  items: z.array(accountMovementRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

export const DETAIL_RECENT_LIMIT = 20

export const accountPartyDetailRequestSchema = z.strictObject({
  accountPartyId: z.number().int().positive()
})

/** Ödenmemiş veya kısmi ödenmiş onaylı fatura. Kalan tutar FIFO dağıtımından türetilir. */
export const openInvoiceSchema = z.object({
  id: z.number().int().positive(),
  invoiceNumber: z.string().nullable(),
  type: z.enum(['SALES', 'PURCHASE']),
  issueDate: z.string(),
  dueDate: z.string().nullable(),
  grandTotal: z.number().int().nonnegative(),
  remainingAmount: z.number().int().positive(),
  paymentStatus: z.enum(['UNPAID', 'PARTIAL'])
})

/**
 * Cari detayı: kart, hareketlerden türeyen toplamlar, son hareketler (yürüyen bakiyeli) ve açık
 * faturalar. `netBalance` = borç - alacak; pozitif cari borçlu, negatif biz borçluyuz.
 */
export const accountPartyDetailSchema = z.object({
  party: accountPartyRecordSchema,
  summary: z.object({
    totalDebit: z.number().int(),
    totalCredit: z.number().int(),
    netBalance: z.number().int()
  }),
  recentMovements: z.array(accountMovementRecordSchema),
  openInvoices: z.array(openInvoiceSchema)
})

export type AccountPartyDetail = z.output<typeof accountPartyDetailSchema>
export type OpenInvoice = z.output<typeof openInvoiceSchema>
export type AccountMovementItem = z.output<typeof accountMovementRecordSchema>
