import { displayDateToIso } from '@renderer/pages/invoices/invoices-list-model'
import type { IpcRequest } from '@shared/ipc/contract'
import { cashTransferInputSchema } from '@shared/schemas/cash-movement'
import type { FieldErrors } from '@shared/types/ipc'
import { tryParseTLToCents } from '@shared/utils/currency'
import { dateToDateOnly, formatDate } from '@shared/utils/date'

/** Virman formundaki ham değerler: tutar TL metni, tarih `GG.AA.YYYY`. */
export interface CashTransferValues {
  fromAccountId: number | null
  toAccountId: number | null
  amount: string
  date: string
  description: string
}

export type CashTransferField = keyof CashTransferValues

export type CashTransferErrors = Partial<Record<CashTransferField, string>>

const FIELDS: readonly string[] = ['fromAccountId', 'toAccountId', 'amount', 'date', 'description']

const isField = (name: string): name is CashTransferField => FIELDS.includes(name)

export const TRANSFER_SUCCESS_MESSAGE = 'Virman kaydedildi'
export const TRANSFER_FAILED_MESSAGE = 'Virman kaydedilemedi. Tekrar deneyin.'

export function initialTransferValues(today: Date = new Date()): CashTransferValues {
  return {
    fromAccountId: null,
    toAccountId: null,
    amount: '',
    date: formatDate(dateToDateOnly(today)),
    description: ''
  }
}

export type ConvertResult =
  | { ok: true; input: IpcRequest<'cash-movement:transfer'> }
  | { ok: false; fieldErrors: CashTransferErrors }

/** Form değerlerini kuruşa ve ISO tarihe çevirip şemayla doğrular; hatalar alan adıyla döner. */
export function convertTransferValues(values: CashTransferValues): ConvertResult {
  const errors: CashTransferErrors = {}
  const amountText = values.amount.trim()
  const cents = amountText === '' ? null : tryParseTLToCents(amountText)
  if (cents === null) {
    errors.amount = amountText === '' ? 'Tutarı girin' : 'Tutar geçerli değil. Örnek: 1.250,50'
  }
  const date = displayDateToIso(values.date)
  if (date === null) errors.date = 'Tarih geçerli bir tarih olmalı; örnek: 06.11.2026'

  const parsed = cashTransferInputSchema.safeParse({
    fromAccountId: values.fromAccountId ?? undefined,
    toAccountId: values.toAccountId ?? undefined,
    amount: cents ?? undefined,
    date: date ?? undefined,
    description: values.description
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      // Çevrilemeyen alanlar için kendi (daha açıklayıcı) mesajımız korunur.
      if (isField(key)) errors[key] ??= issue.message
    }
  }
  // Şemanın "hesaplar farklı olmalı" kuralı başka alan hatalıyken çalışmaz; burada da denetlenir.
  if (values.fromAccountId !== null && values.fromAccountId === values.toAccountId) {
    errors.toAccountId ??= 'Giriş hesabı çıkış hesabından farklı olmalı'
  }
  if (!parsed.success || Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors }
  return { ok: true, input: parsed.data }
}

/** Sunucudan dönen alan hatalarından forma bağlanabilenleri ayıklar (ilk mesaj). */
export function transferServerErrors(fieldErrors: FieldErrors | undefined): CashTransferErrors {
  const out: CashTransferErrors = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if (isField(key) && first) out[key] = first
  }
  return out
}
