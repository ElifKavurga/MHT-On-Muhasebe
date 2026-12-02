import { z } from 'zod'
import { CHEQUE_DIRECTIONS, CHEQUE_KINDS, CHEQUE_STATUSES } from '../constants/cheque'
import { MAX_CASH_AMOUNT } from './cash-movement'
import { dateOnly } from './report'

const idSchema = (message: string) => z.number({ error: message }).int(message).positive(message)
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} en fazla ${String(max)} karakter olmalı`)
    .default('')

/**
 * Çek/senet kaydı girdisi. Durum girdide yoktur: alınan çek portföyde, verilen çek "verildi"
 * durumunda başlar. Senette banka bilgisi olmaz. Vade, düzenleme tarihinden önce olamaz.
 */
export const chequeInputSchema = z
  .strictObject({
    direction: z.enum(CHEQUE_DIRECTIONS, { error: 'Alınan veya verilen seçin' }),
    kind: z.enum(CHEQUE_KINDS, { error: 'Çek veya senet seçin' }),
    documentNumber: z
      .string({ error: 'Çek/senet numarasını girin' })
      .trim()
      .min(1, 'Çek/senet numarasını girin')
      .max(40, 'Numara en fazla 40 karakter olmalı'),
    bankName: optionalText(80, 'Banka adı'),
    bankBranch: optionalText(80, 'Şube'),
    issueDate: dateOnly('Düzenleme tarihi geçerli bir tarih olmalı'),
    dueDate: dateOnly('Vade tarihi geçerli bir tarih olmalı'),
    amount: z
      .number({ error: 'Tutar sayı olmalı' })
      .int('Tutar tam sayı kuruş olmalı')
      .positive('Tutar sıfırdan büyük olmalı')
      .max(MAX_CASH_AMOUNT, 'Tutar çok büyük'),
    accountPartyId: idSchema('Cari seçin'),
    description: optionalText(300, 'Açıklama')
  })
  .superRefine((v, ctx) => {
    if (v.dueDate < v.issueDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['dueDate'],
        message: 'Vade, düzenleme tarihinden önce olamaz'
      })
    }
    if (v.kind === 'NOTE' && (v.bankName !== '' || v.bankBranch !== '')) {
      ctx.addIssue({
        code: 'custom',
        path: ['bankName'],
        message: 'Senette banka bilgisi olmaz'
      })
    }
  })

export type ChequeInput = z.output<typeof chequeInputSchema>

export const chequeRecordSchema = z.object({
  id: z.number().int(),
  direction: z.enum(CHEQUE_DIRECTIONS),
  kind: z.enum(CHEQUE_KINDS),
  documentNumber: z.string(),
  bankName: z.string().nullable(),
  bankBranch: z.string().nullable(),
  issueDate: z.string(),
  dueDate: z.string(),
  amount: z.number().int(),
  accountPartyId: z.number().int(),
  partyName: z.string(),
  status: z.enum(CHEQUE_STATUSES),
  endorsedPartyId: z.number().int().nullable(),
  endorsedPartyName: z.string().nullable(),
  cashAccountId: z.number().int().nullable(),
  description: z.string().nullable(),
  createdAt: z.string()
})
export type ChequeRecord = z.infer<typeof chequeRecordSchema>

export const chequeListRequestSchema = z.strictObject({
  direction: z.enum(CHEQUE_DIRECTIONS).optional(),
  status: z.enum(CHEQUE_STATUSES).optional(),
  accountPartyId: z.number().int().positive().optional(),
  /** Vade aralığı, uçlar dahil. */
  dueFrom: dateOnly('Başlangıç tarihi geçerli bir tarih olmalı').optional(),
  dueTo: dateOnly('Bitiş tarihi geçerli bir tarih olmalı').optional()
})
export type ChequeListRequest = z.infer<typeof chequeListRequestSchema>

export const chequeListResponseSchema = z.object({
  items: z.array(chequeRecordSchema),
  /** Listelenenlerin tutar toplamı (iptal hariç). */
  total: z.number().int()
})

/**
 * Durum geçişi girdisi. Tahsil ve ödemede kasa/banka hesabı, ciroda ciro edilen cari zorunludur.
 * Tarih verilmezse servis bugünü kullanır. Hangi geçişin izinli olduğunu servis denetler.
 */
export const chequeTransitionInputSchema = z
  .strictObject({
    id: idSchema('Kayıt seçin'),
    to: z.enum(['COLLECTED', 'ENDORSED', 'BOUNCED', 'PAID', 'CANCELLED'], {
      error: 'Yeni durumu seçin'
    }),
    date: dateOnly('Tarih geçerli bir tarih olmalı').optional(),
    cashAccountId: idSchema('Kasa veya banka hesabı seçin').optional(),
    endorsedPartyId: idSchema('Ciro edilen cariyi seçin').optional()
  })
  .superRefine((v, ctx) => {
    if ((v.to === 'COLLECTED' || v.to === 'PAID') && v.cashAccountId === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['cashAccountId'],
        message: 'Kasa veya banka hesabı seçin'
      })
    }
    if (v.to === 'ENDORSED' && v.endorsedPartyId === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['endorsedPartyId'],
        message: 'Ciro edilen cariyi seçin'
      })
    }
  })
export type ChequeTransitionInput = z.output<typeof chequeTransitionInputSchema>

export const chequeGetRequestSchema = z.strictObject({ id: idSchema('Kayıt seçin') })
