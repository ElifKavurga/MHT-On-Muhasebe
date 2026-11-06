import { z } from 'zod'
import { ACCOUNT_MOVEMENT_TYPES } from '../types/account-movement'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './account-party'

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

export type AccountMovementItem = z.output<typeof accountMovementRecordSchema>
