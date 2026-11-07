import { z } from 'zod'
import { MAX_CASH_AMOUNT } from './cash-movement'

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)

/** Faturaya doğrudan tahsilat/ödeme girdisi. Tür faturadan gelir: satış tahsilat, alış ödemedir. */
export const invoicePaymentInputSchema = z.strictObject({
  invoiceId: idSchema('Fatura seçin'),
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

export type InvoicePaymentInput = z.output<typeof invoicePaymentInputSchema>

export const PAYMENT_TYPES = ['COLLECTION', 'PAYMENT'] as const

export const invoicePaymentRecordSchema = z.object({
  id: z.number().int().positive(),
  invoiceId: z.number().int().positive(),
  cashAccountId: z.number().int().positive(),
  cashAccountName: z.string(),
  type: z.enum(PAYMENT_TYPES),
  amount: z.number().int().positive(),
  date: z.string(),
  description: z.string().nullable(),
  createdAt: z.string()
})

/** Kayıt sonucu: ödeme ve faturanın işlem sonrası kalan tutarı. Kalan 0 ise fatura kapanmıştır. */
export const invoicePaymentResultSchema = z.object({
  payment: invoicePaymentRecordSchema,
  remainingAmount: z.number().int().nonnegative(),
  isFullyPaid: z.boolean()
})

export const invoicePaymentListRequestSchema = z.strictObject({
  invoiceId: idSchema('Fatura seçin')
})

export const invoicePaymentListResponseSchema = z.object({
  items: z.array(invoicePaymentRecordSchema)
})

export type InvoicePaymentRecord = z.output<typeof invoicePaymentRecordSchema>
