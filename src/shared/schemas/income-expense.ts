import { z } from 'zod'
import { INCOME_EXPENSE_CATEGORIES, INCOME_EXPENSE_TYPES } from '../constants/income-expense'
import { MAX_CASH_AMOUNT } from './cash-movement'
import { dateOnly } from './report'

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)

/** Gelir/gider girdisi. Tarih verilmezse servis bugünü kullanır; kategori türe uygun olmalı. */
export const incomeExpenseInputSchema = z
  .strictObject({
    type: z.enum(INCOME_EXPENSE_TYPES, { error: 'Gelir veya gider seçin' }),
    category: z.string({ error: 'Kategori seçin' }).min(1, 'Kategori seçin'),
    amount: z
      .number({ error: 'Tutar sayı olmalı' })
      .int('Tutar tam sayı kuruş olmalı')
      .positive('Tutar sıfırdan büyük olmalı')
      .max(MAX_CASH_AMOUNT, 'Tutar çok büyük'),
    date: dateOnly('Tarih geçerli bir tarih olmalı').optional(),
    cashAccountId: idSchema('Kasa veya banka hesabı seçin'),
    documentNo: z.string().trim().max(60, 'Belge no en fazla 60 karakter olmalı').default(''),
    description: z.string().trim().max(300, 'Açıklama en fazla 300 karakter olmalı').default('')
  })
  .refine((v) => INCOME_EXPENSE_CATEGORIES[v.type].includes(v.category), {
    path: ['category'],
    message: 'Kategori seçilen türe uygun olmalı'
  })

export type IncomeExpenseInput = z.output<typeof incomeExpenseInputSchema>

export const incomeExpenseRecordSchema = z.object({
  id: z.number().int(),
  type: z.enum(INCOME_EXPENSE_TYPES),
  category: z.string(),
  amount: z.number().int(),
  date: z.string(),
  cashAccountId: z.number().int(),
  cashAccountName: z.string(),
  documentNo: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(['ISSUED', 'CANCELLED']),
  createdAt: z.string()
})
export type IncomeExpenseRecord = z.infer<typeof incomeExpenseRecordSchema>

export const incomeExpenseListRequestSchema = z.strictObject({
  startDate: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı').optional(),
  endDate: dateOnly('Bitiş tarihi geçerli bir tarih olmalı').optional(),
  type: z.enum(INCOME_EXPENSE_TYPES).optional()
})
export type IncomeExpenseListRequest = z.infer<typeof incomeExpenseListRequestSchema>

export const incomeExpenseListResponseSchema = z.object({
  items: z.array(incomeExpenseRecordSchema),
  /** Listelenen geçerli (iptal edilmemiş) kayıtların toplamı. */
  incomeTotal: z.number().int(),
  expenseTotal: z.number().int()
})

export const incomeExpenseCancelRequestSchema = z.strictObject({ id: idSchema('Kayıt seçin') })
