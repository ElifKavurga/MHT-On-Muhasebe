import { cashAccountInputSchema, type CashAccountInput } from '@shared/schemas/cash-account'
import type { CashAccountRecord, CashAccountType } from '@shared/types/cash-account'
import type { FieldErrors } from '@shared/types/ipc'
import { MAX_OPENING_BALANCE } from '@shared/schemas/cash-account'
import { tryParseTLToCents } from '@shared/utils/currency'

/**
 * Formdaki ham değerler. Bakiye elle girilemez; yeni hesapta yalnızca açılış bakiyesi (TL metni,
 * boş = 0, negatif olabilir) girilir ve hareket olarak yazılır.
 */
export interface CashAccountFormValues {
  code: string
  name: string
  type: CashAccountType
  bankName: string
  iban: string
  accountNumber: string
  openingBalance: string
}

export type CashAccountFormField = keyof CashAccountFormValues

export const EMPTY_CASH_ACCOUNT_FORM_VALUES: CashAccountFormValues = {
  code: '',
  name: '',
  type: 'CASH',
  bankName: '',
  iban: '',
  accountNumber: '',
  openingBalance: ''
}

export type CashAccountFormMode = { mode: 'create' } | { mode: 'edit'; record: CashAccountRecord }

const FIELDS = Object.keys(EMPTY_CASH_ACCOUNT_FORM_VALUES) as CashAccountFormField[]

export function isCashAccountFormField(name: string): name is CashAccountFormField {
  return (FIELDS as string[]).includes(name)
}

/** Ekleme modunda boş form (Nakit kasa), düzenleme modunda mevcut kayıt değerleri. */
export function toFormValues(target: CashAccountFormMode): CashAccountFormValues {
  if (target.mode === 'create') return { ...EMPTY_CASH_ACCOUNT_FORM_VALUES }
  const r = target.record
  return {
    code: r.code ?? '',
    name: r.name,
    type: r.type,
    bankName: r.bankName ?? '',
    iban: r.iban ?? '',
    accountNumber: r.accountNumber ?? '',
    // Açılış bakiyesi yalnızca yeni hesapta girilir.
    openingBalance: ''
  }
}

export function formTitle(target: CashAccountFormMode): string {
  return target.mode === 'create' ? 'Yeni kasa/banka' : 'Hesap düzenle'
}

export function codeHint(target: CashAccountFormMode): string {
  return target.mode === 'create'
    ? 'Boş bırakırsanız otomatik verilir (örn. KSA-0001)'
    : 'Boş bırakırsanız mevcut kod korunur'
}

export function successMessage(target: CashAccountFormMode): string {
  return target.mode === 'create' ? 'Hesap eklendi' : 'Hesap güncellendi'
}

/** Banka adı, IBAN ve hesap no yalnızca banka ve POS hesaplarında gösterilir. */
export function showsBankFields(type: CashAccountType): boolean {
  return type !== 'CASH'
}

export const BANK_FIELDS = ['bankName', 'iban', 'accountNumber'] as const

/** Nakit kasada banka alanları boşaltılır; diğer türlerde değerler aynen kalır. */
export function withTypeRules(values: CashAccountFormValues): CashAccountFormValues {
  if (showsBankFields(values.type)) return values
  return { ...values, bankName: '', iban: '', accountNumber: '' }
}

export const OPENING_BALANCE_HINT = 'Boş bırakırsanız 0 olur. Eksi bakiye için başına - koyun'

export type ConvertResult =
  | { ok: true; input: CashAccountInput & { openingBalance: number } }
  | { ok: false; fieldErrors: Partial<Record<CashAccountFormField, string>> }

/**
 * Form değerlerini şemaya uygun girdiye çevirir. Nakit kasada gizli banka alanları
 * boşaltılır; şema hataları (ör. geçersiz IBAN) alan bazında Türkçe mesaj döner.
 */
export function convertFormValues(values: CashAccountFormValues): ConvertResult {
  const { openingBalance, ...fields } = withTypeRules(values)
  const parsed = cashAccountInputSchema.safeParse(fields)
  const errors: Partial<Record<CashAccountFormField, string>> = {}
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      if (isCashAccountFormField(key) && !errors[key]) errors[key] = issue.message
    }
  }
  const cents = openingBalance.trim() === '' ? 0 : tryParseTLToCents(openingBalance.trim())
  if (cents === null || Math.abs(cents) > MAX_OPENING_BALANCE) {
    errors.openingBalance = 'Açılış bakiyesi geçerli bir tutar olmalı (örn. 1.500,00)'
  }
  if (!parsed.success || cents === null || Object.keys(errors).length > 0) {
    return { ok: false, fieldErrors: errors }
  }
  return { ok: true, input: { ...parsed.data, openingBalance: cents } }
}

/** Sunucudan dönen alan hatalarından forma bağlanabilenleri ayıklar (ilk mesaj). */
export function serverFieldErrors(
  fieldErrors: FieldErrors | undefined
): Partial<Record<CashAccountFormField, string>> {
  const out: Partial<Record<CashAccountFormField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if (isCashAccountFormField(key) && first) out[key] = first
  }
  return out
}
