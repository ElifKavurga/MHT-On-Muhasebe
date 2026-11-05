import { accountPartyInputSchema, type AccountPartyInput } from '@shared/schemas/account-party'
import type { FieldErrors } from '@shared/types/ipc'
import type { AccountPartyRecord, AccountPartyType } from '@shared/types/account-party'
import { formatTL, tryParseTLToCents } from '@shared/utils/currency'

/** Formdaki ham değerler: sayılar metin olarak tutulur, kuruş dönüşümü gönderirken yapılır. */
export interface CustomerFormValues {
  code: string
  name: string
  type: AccountPartyType
  taxOffice: string
  taxNumber: string
  phone: string
  email: string
  address: string
  paymentTermDays: string
  /** TL metni, örn. "1.250,50". */
  creditLimit: string
}

export type CustomerFormField = keyof CustomerFormValues

export const EMPTY_CUSTOMER_FORM: CustomerFormValues = {
  code: '',
  name: '',
  type: 'CUSTOMER',
  taxOffice: '',
  taxNumber: '',
  phone: '',
  email: '',
  address: '',
  paymentTermDays: '0',
  creditLimit: '0,00'
}

export type CustomerFormMode = { mode: 'create' } | { mode: 'edit'; record: AccountPartyRecord }

const FIELDS = Object.keys(EMPTY_CUSTOMER_FORM) as CustomerFormField[]

export function isCustomerFormField(name: string): name is CustomerFormField {
  return (FIELDS as string[]).includes(name)
}

/** Ekleme modunda boş form, düzenleme modunda mevcut kayıt değerleri. Bakiyeler forma alınmaz. */
export function toFormValues(target: CustomerFormMode): CustomerFormValues {
  if (target.mode === 'create') return { ...EMPTY_CUSTOMER_FORM }
  const r = target.record
  return {
    code: r.code ?? '',
    name: r.name,
    type: r.type,
    taxOffice: r.taxOffice ?? '',
    taxNumber: r.taxNumber ?? '',
    phone: r.phone ?? '',
    email: r.email ?? '',
    address: r.address ?? '',
    paymentTermDays: String(r.paymentTermDays),
    creditLimit: formatTL(r.creditLimit, { symbol: false })
  }
}

export function formTitle(target: CustomerFormMode): string {
  return target.mode === 'create' ? 'Yeni cari' : 'Cari düzenle'
}

export function codeHint(target: CustomerFormMode): string {
  return target.mode === 'create'
    ? 'Boş bırakırsanız otomatik verilir (örn. CARI-0001)'
    : 'Boş bırakırsanız mevcut kod korunur'
}

export function successMessage(target: CustomerFormMode): string {
  return target.mode === 'create' ? 'Cari eklendi' : 'Cari güncellendi'
}

export type ConvertResult =
  | { ok: true; input: AccountPartyInput }
  | { ok: false; fieldErrors: Partial<Record<CustomerFormField, string>> }

/**
 * Form değerlerini şemaya uygun girdiye çevirir: kredi limiti TL metninden kuruşa, vade günü
 * metinden sayıya. Çevrilemeyen alanlar ve şema hataları alan bazında Türkçe mesaj döner.
 */
export function convertFormValues(values: CustomerFormValues): ConvertResult {
  const errors: Partial<Record<CustomerFormField, string>> = {}

  const creditText = values.creditLimit.trim()
  const creditCents = creditText === '' ? 0 : tryParseTLToCents(creditText)
  if (creditCents === null) {
    errors.creditLimit = 'Kredi limiti geçerli bir tutar olmalı; örnek: 1.250,50'
  }

  const termText = values.paymentTermDays.trim()
  const term = termText === '' ? 0 : /^\d+$/.test(termText) ? Number(termText) : Number.NaN
  if (Number.isNaN(term)) errors.paymentTermDays = 'Vade günü tam sayı olmalı'

  const parsed = accountPartyInputSchema.safeParse({
    ...values,
    paymentTermDays: Number.isNaN(term) ? 0 : term,
    creditLimit: creditCents ?? 0
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      if (isCustomerFormField(key) && !errors[key]) errors[key] = issue.message
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors }
  if (!parsed.success) return { ok: false, fieldErrors: {} }
  return { ok: true, input: parsed.data }
}

/** Sunucudan dönen alan hatalarından forma bağlanabilenleri ayıklar (ilk mesaj). */
export function serverFieldErrors(
  fieldErrors: FieldErrors | undefined
): Partial<Record<CustomerFormField, string>> {
  const out: Partial<Record<CustomerFormField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if (isCustomerFormField(key) && first) out[key] = first
  }
  return out
}
