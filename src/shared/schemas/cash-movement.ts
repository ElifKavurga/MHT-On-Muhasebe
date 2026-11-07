import { z } from 'zod'
import { CASH_MOVEMENT_TYPES } from '../types/cash-movement'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './account-party'

/** Tek bir tahsilat veya ödemenin üst sınırı (kuruş): bakiye toplamlarının güvenli kalması için. */
export const MAX_CASH_AMOUNT = 10_000_000_000_000

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)

/**
 * Tahsilat ve ödeme girdisi. Bakiyeler girdide yoktur; hareketlerden türetilir.
 * Tarih verilmezse servis bugünü kullanır.
 */
export const cashMovementInputSchema = z.strictObject({
  accountPartyId: idSchema('Cari seçin'),
  cashAccountId: idSchema('Kasa veya banka hesabı seçin'),
  amount: z
    .number({ error: 'Tutar sayı olmalı' })
    .int('Tutar tam sayı kuruş olmalı')
    .positive('Tutar sıfırdan büyük olmalı')
    .max(MAX_CASH_AMOUNT, 'Tutar çok büyük'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih geçerli bir tarih olmalı (YYYY-AA-GG)')
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`)
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
    }, 'Tarih geçerli bir tarih olmalı')
    .optional(),
  description: z.string().trim().max(300, 'Açıklama en fazla 300 karakter olmalı').default('')
})

export type CashMovementInput = z.output<typeof cashMovementInputSchema>

/** Virman girdisi: iki farklı hesap, pozitif tutar. Tarih verilmezse servis bugünü kullanır. */
export const cashTransferInputSchema = z
  .strictObject({
    fromAccountId: idSchema('Çıkış hesabını seçin'),
    toAccountId: idSchema('Giriş hesabını seçin'),
    amount: cashMovementInputSchema.shape.amount,
    date: cashMovementInputSchema.shape.date,
    description: cashMovementInputSchema.shape.description
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, {
    path: ['toAccountId'],
    message: 'Giriş hesabı çıkış hesabından farklı olmalı'
  })

export type CashTransferInput = z.output<typeof cashTransferInputSchema>

/** Nakit hareketi. `runningBalance` o satır dahil hesap bakiyesidir. */
export const cashMovementRecordSchema = z.object({
  id: z.number().int().positive(),
  cashAccountId: z.number().int().positive(),
  accountPartyId: z.number().int().positive().nullable(),
  accountPartyName: z.string().nullable(),
  type: z.enum(CASH_MOVEMENT_TYPES),
  amount: z.number().int(),
  runningBalance: z.number().int(),
  date: z.string(),
  description: z.string().nullable(),
  createdAt: z.string()
})

/** Virman sonucu: çıkış ve giriş hareketleri. */
export const cashTransferResultSchema = z.object({
  out: cashMovementRecordSchema,
  in: cashMovementRecordSchema
})

/** Liste isteği: hesap ve sayfalama. Yeni hareket önce gelir. */
export const cashMovementListRequestSchema = z.strictObject({
  cashAccountId: idSchema('Kasa veya banka hesabı seçin'),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export const cashMovementListResponseSchema = z.object({
  items: z.array(cashMovementRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

export type CashMovementItem = z.output<typeof cashMovementRecordSchema>
