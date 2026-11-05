import { z } from 'zod'
import { ACCOUNT_PARTY_TYPES } from '../types/account-party'
import { optionalText, optionalWith } from './company'

/** Kuruş cinsinden tam sayı tutar; kayan nokta kabul edilmez. */
export const cents = (label: string) =>
  z
    .number({ error: `${label} sayı olmalı` })
    .int(`${label} tam sayı kuruş olmalı`)
    .nonnegative(`${label} negatif olamaz`)
    .max(Number.MAX_SAFE_INTEGER, `${label} çok büyük`)

/** Cari ekleme ve güncelleme girdisi. Bakiyeler girdide yoktur. */
export const accountPartyInputSchema = z.strictObject({
  code: optionalWith(
    z.string().trim().max(20, 'Cari kodu en fazla 20 karakter olmalı'),
    (v) => /^[A-Za-z0-9-]+$/.test(v),
    'Cari kodu yalnızca harf, rakam ve tire içerebilir; boş bırakırsanız otomatik verilir'
  ),
  name: z
    .string()
    .trim()
    .min(2, 'Cari adı en az 2 karakter olmalı')
    .max(120, 'Cari adı en fazla 120 karakter olmalı'),
  type: z.enum(ACCOUNT_PARTY_TYPES, { error: 'Cari türü müşteri, tedarikçi veya ikisi olmalı' }),
  taxOffice: optionalText(80, 'Vergi dairesi'),
  taxNumber: optionalWith(
    z.string().trim(),
    (v) => /^\d{10}$|^\d{11}$/.test(v),
    'Vergi numarası 10 haneli (vergi kimlik no) veya 11 haneli (TC kimlik no) olmalı'
  ),
  phone: optionalWith(
    z.string().trim().max(30, 'Telefon numarası en fazla 30 karakter olmalı'),
    (v) => /^\+?\d{10,13}$/.test(v.replace(/[\s()-]/g, '')),
    'Telefon numarası geçerli değil; örnek: 0532 123 45 67'
  ),
  email: optionalWith(
    z.string().trim().max(120, 'E-posta en fazla 120 karakter olmalı'),
    (v) => z.email().safeParse(v).success,
    'E-posta adresi geçerli değil; örnek: ad@firma.com'
  ),
  address: optionalText(300, 'Adres'),
  paymentTermDays: z
    .number({ error: 'Vade günü sayı olmalı' })
    .int('Vade günü tam sayı olmalı')
    .min(0, 'Vade günü negatif olamaz')
    .max(365, 'Vade günü en fazla 365 olmalı'),
  creditLimit: cents('Kredi limiti')
})

export type AccountPartyInput = z.output<typeof accountPartyInputSchema>
export type AccountPartyFormInput = z.input<typeof accountPartyInputSchema>

export const EMPTY_ACCOUNT_PARTY_FORM: AccountPartyFormInput = {
  code: '',
  name: '',
  type: 'CUSTOMER',
  taxOffice: '',
  taxNumber: '',
  phone: '',
  email: '',
  address: '',
  paymentTermDays: 0,
  creditLimit: 0
}

/** Veritabanından okunan bakiye alanları: tam sayı kuruş, negatif olamaz. */
export const accountPartyBalanceSchema = z.strictObject({
  alacakBakiye: cents('Alacak bakiyesi'),
  borcBakiye: cents('Borç bakiyesi')
})

/** Cari kaydı (yanıt). Tutarlar tam sayı kuruştur. */
export const accountPartyRecordSchema = z.object({
  id: z.number().int().positive(),
  code: z.string().nullable(),
  name: z.string(),
  type: z.enum(ACCOUNT_PARTY_TYPES),
  taxOffice: z.string().nullable(),
  taxNumber: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string().nullable(),
  paymentTermDays: z.number().int(),
  creditLimit: z.number().int(),
  alacakBakiye: z.number().int(),
  borcBakiye: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
})

export const MAX_PAGE_SIZE = 200
export const DEFAULT_PAGE_SIZE = 50

/** Liste isteği: arama metni, tür, aktiflik ve sayfalama. `isActive` verilmezse yalnızca aktifler gelir. */
export const accountPartyListRequestSchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  type: z.enum(ACCOUNT_PARTY_TYPES).optional(),
  isActive: z.union([z.boolean(), z.literal('all')]).default(true),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export const accountPartyListResponseSchema = z.object({
  items: z.array(accountPartyRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int(),
  pageSize: z.number().int()
})

export const accountPartyIdRequestSchema = z.strictObject({ id: z.number().int().positive() })

/** Güncelleme: kimlik ve cari alanları; bakiye alanı kabul edilmez. */
export const accountPartyUpdateRequestSchema = accountPartyInputSchema.extend({
  id: z.number().int().positive()
})
