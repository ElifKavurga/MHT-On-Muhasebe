import { z } from 'zod'

/** Mantıksal alan adları; `Setting` tablosunda `company.` önekiyle saklanır. */
export const COMPANY_SETTING_KEYS = {
  title: 'company.title',
  taxNo: 'company.tax_no',
  taxOffice: 'company.tax_office',
  address: 'company.address',
  phone: 'company.phone',
  email: 'company.email',
  logo: 'company.logo'
} as const

/** Logo veri URL'sinin azami uzunluğu (yaklaşık 512 KB dosya). SVG kabul edilmez. */
export const MAX_LOGO_DATA_URL_LENGTH = 700_000

const LOGO_PATTERN = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/

export const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} en fazla ${String(max)} karakter olmalı`)

/** Boş bırakılabilen alan: boşsa geçer, doluysa kurala uymalıdır. */
export const optionalWith = (
  schema: z.ZodString,
  check: (value: string) => boolean,
  message: string
): z.ZodString => schema.refine((value) => value === '' || check(value), message)

/** Firma bilgileri (kurulum sihirbazı adım 1). Zorunlu alan yalnızca unvandır. */
export const companyInfoSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(2, 'Unvan en az 2 karakter olmalı')
    .max(120, 'Unvan en fazla 120 karakter olmalı'),
  taxNo: optionalWith(
    z.string().trim(),
    (v) => /^\d{10}$|^\d{11}$/.test(v),
    'Vergi numarası 10 haneli (vergi kimlik no) veya 11 haneli (TC kimlik no) olmalı'
  ),
  taxOffice: optionalText(80, 'Vergi dairesi'),
  address: optionalText(300, 'Adres'),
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
  logo: optionalWith(
    z.string(),
    (v) => v.length <= MAX_LOGO_DATA_URL_LENGTH && LOGO_PATTERN.test(v),
    'Logo PNG veya JPEG olmalı ve 512 KB değerini geçmemeli'
  )
})

export type CompanyInfo = z.output<typeof companyInfoSchema>
export type CompanyInfoInput = z.input<typeof companyInfoSchema>

export const EMPTY_COMPANY_INFO: CompanyInfoInput = {
  title: '',
  taxNo: '',
  taxOffice: '',
  address: '',
  phone: '',
  email: '',
  logo: ''
}
