import { z } from 'zod'
import { CASH_ACCOUNT_TYPES } from '../types/cash-account'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './account-party'
import { optionalWith } from './company'

/** IBAN'ı boşluklardan arındırıp büyük harfe çevirir. */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase()
}

/**
 * Türk IBAN'ı denetler: `TR` + 24 rakam (26 karakter) ve ISO 7064 mod 97 sağlama toplamı.
 * Girdi normalleştirilmiş olmalıdır.
 */
export function isValidTurkishIban(iban: string): boolean {
  if (!/^TR\d{24}$/.test(iban)) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const digits = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97
  }
  return remainder === 1
}

/** Hesap alanları; kasa/banka/POS ayrımı `refineBankFields` ile denetlenir. */
export const cashAccountBaseSchema = z.strictObject({
  code: optionalWith(
    z.string().trim().max(20, 'Hesap kodu en fazla 20 karakter olmalı'),
    (v) => /^[A-Za-z0-9-]+$/.test(v),
    'Hesap kodu yalnızca harf, rakam ve tire içerebilir; boş bırakırsanız otomatik verilir'
  ).default(''),
  name: z
    .string()
    .trim()
    .min(2, 'Hesap adı en az 2 karakter olmalı')
    .max(120, 'Hesap adı en fazla 120 karakter olmalı'),
  type: z.enum(CASH_ACCOUNT_TYPES, { error: 'Hesap türü kasa, banka veya POS olmalı' }),
  bankName: z.string().trim().max(80, 'Banka adı en fazla 80 karakter olmalı').default(''),
  iban: z
    .string()
    .trim()
    .transform(normalizeIban)
    .refine(
      (v) => v === '' || isValidTurkishIban(v),
      'IBAN geçerli değil; TR ile başlayan 26 karakterlik IBAN girin'
    )
    .default(''),
  accountNumber: optionalWith(
    z.string().trim().max(34, 'Hesap numarası en fazla 34 karakter olmalı'),
    (v) => /^[A-Za-z0-9 -]+$/.test(v),
    'Hesap numarası yalnızca harf, rakam, boşluk ve tire içerebilir'
  ).default('')
})

type BankFields = Pick<
  z.output<typeof cashAccountBaseSchema>,
  'type' | 'bankName' | 'iban' | 'accountNumber'
>

/** Kasa hesabında banka bilgisi olmaz; banka ve POS'ta bu alanlar isteğe bağlıdır. */
export function refineBankFields(value: BankFields, ctx: z.RefinementCtx): void {
  if (value.type !== 'CASH') return
  const fields = [
    ['bankName', value.bankName],
    ['iban', value.iban],
    ['accountNumber', value.accountNumber]
  ] as const
  for (const [path, v] of fields) {
    if (v !== '') {
      ctx.addIssue({
        code: 'custom',
        path: [path],
        message:
          'Kasa hesabında banka bilgisi olmaz; türü banka veya POS yapın ya da alanı boşaltın'
      })
    }
  }
}

/**
 * Hesap ekleme ve güncelleme girdisi. Bakiye girdide yoktur; bakiye hareketlerden oluşur,
 * elle girilemez.
 */
export const cashAccountInputSchema = cashAccountBaseSchema.superRefine(refineBankFields)

/** En büyük açılış bakiyesi (kuruş): 1 trilyon TL. */
export const MAX_OPENING_BALANCE = 100_000_000_000_000

/**
 * Yeni hesap girdisi. Açılış bakiyesi kuruş cinsinden tam sayıdır: pozitif ise hesaba giriş,
 * negatif ise çıkış hareketi olarak yazılır; sonraki bakiye yine hareketlerden oluşur.
 */
export const cashAccountCreateSchema = cashAccountBaseSchema
  .extend({
    openingBalance: z
      .number('Açılış bakiyesi geçerli bir tutar olmalı')
      .int('Açılış bakiyesi kuruş cinsinden tam sayı olmalı')
      .min(-MAX_OPENING_BALANCE, 'Açılış bakiyesi çok büyük')
      .max(MAX_OPENING_BALANCE, 'Açılış bakiyesi çok büyük')
      .default(0)
  })
  .superRefine(refineBankFields)

export type CashAccountCreateInput = z.output<typeof cashAccountCreateSchema>
export type CashAccountInput = z.output<typeof cashAccountInputSchema>
export type CashAccountFormInput = z.input<typeof cashAccountInputSchema>

export const EMPTY_CASH_ACCOUNT_FORM: CashAccountFormInput = {
  code: '',
  name: '',
  type: 'CASH',
  bankName: '',
  iban: '',
  accountNumber: ''
}

/** Hesap kaydı (yanıt). Bakiye tam sayı kuruştur ve negatif olabilir. */
export const cashAccountRecordSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().nullable(),
  name: z.string(),
  type: z.enum(CASH_ACCOUNT_TYPES),
  bankName: z.string().nullable(),
  iban: z.string().nullable(),
  accountNumber: z.string().nullable(),
  balance: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
})

/** Liste isteği: arama (ad, kod, IBAN, banka adı), tür, aktiflik ve sayfalama. `isActive` verilmezse yalnızca aktifler gelir. */
export const cashAccountListRequestSchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  type: z.enum(CASH_ACCOUNT_TYPES).optional(),
  isActive: z.union([z.boolean(), z.literal('all')]).default(true),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export const cashAccountListResponseSchema = z.object({
  items: z.array(cashAccountRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

export const cashAccountIdRequestSchema = z.strictObject({ id: z.number().int().positive() })

/** Güncelleme: kimlik ve hesap alanları; bakiye alanı kabul edilmez. */
export const cashAccountUpdateRequestSchema = cashAccountBaseSchema
  .extend({ id: z.number().int().positive() })
  .superRefine(refineBankFields)
