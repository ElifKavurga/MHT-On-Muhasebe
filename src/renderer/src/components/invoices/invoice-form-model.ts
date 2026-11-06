import { invoiceInputSchema, type InvoiceInput } from '@shared/schemas/invoice'
import type { AccountPartyRecord, AccountPartyType } from '@shared/types/account-party'
import type { FieldErrors } from '@shared/types/ipc'
import type { InvoiceType } from '@shared/types/invoice'
import { DEFAULT_VAT_RATE, type ProductRecord } from '@shared/types/product'
import { dateToDateOnly, formatDate } from '@shared/utils/date'
import { formatTL, tryParseTLToCents } from '@shared/utils/currency'
import {
  type InvoiceSums,
  type LineAmounts,
  MAX_LINE_NET,
  lineAmounts,
  sumLines
} from '@shared/utils/invoice-calc'
import { displayDateToIso } from '@renderer/pages/invoices/invoices-list-model'

/** Formdaki ham kalem: miktar ve birim fiyat metindir (birim fiyat TL, örn. "1.250,50"). */
export interface InvoiceItemFormValues {
  productId: number | null
  quantity: string
  unitPrice: string
  vatRate: number
}

/** Formdaki ham değerler: tarihler `GG.AA.YYYY`, cari seçilene kadar `null`. */
export interface InvoiceFormValues {
  type: InvoiceType
  accountPartyId: number | null
  issueDate: string
  dueDate: string
  invoiceNumber: string
  description: string
  items: InvoiceItemFormValues[]
}

/** Hata anahtarı: `type`, `accountPartyId`, `items` veya `items.2.quantity` gibi. */
export type FormErrors = Record<string, string>

export function emptyItem(): InvoiceItemFormValues {
  return { productId: null, quantity: '1', unitPrice: '0,00', vatRate: DEFAULT_VAT_RATE }
}

/** Yeni fatura: satış, bugünün tarihi, tek boş kalem. */
export function initialValues(today: Date = new Date()): InvoiceFormValues {
  return {
    type: 'SALES',
    accountPartyId: null,
    issueDate: formatDate(dateToDateOnly(today)),
    dueDate: '',
    invoiceNumber: '',
    description: '',
    items: [emptyItem()]
  }
}

export const NUMBER_HINT = 'Boş bırakırsanız otomatik verilir (örn. SAT-2026-0001)'
export const SAVE_FAILED_MESSAGE = 'Fatura kaydedilemedi. Tekrar deneyin.'
export const LOOKUP_FAILED_MESSAGE = 'Cari ve ürün listeleri yüklenemedi. Tekrar deneyin.'

export function formTitle(): string {
  return 'Yeni fatura'
}

export function successMessage(invoiceNumber: string | null): string {
  return invoiceNumber ? `${invoiceNumber} numaralı fatura oluşturuldu` : 'Fatura oluşturuldu'
}

/** Cari seçiminde gösterilecek türler: satışta müşteri, alışta tedarikçi; ikisi de olanlar her yerde. */
export function partyTypesFor(type: InvoiceType): AccountPartyType[] {
  return type === 'SALES' ? ['CUSTOMER', 'BOTH'] : ['SUPPLIER', 'BOTH']
}

/** Birden çok listeyi birleştirir, aynı kaydı bir kez alır ve ada göre sıralar. */
export function mergeParties(lists: readonly AccountPartyRecord[][]): AccountPartyRecord[] {
  const byId = new Map<number, AccountPartyRecord>()
  for (const list of lists) for (const party of list) byId.set(party.id, party)
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}

/** Ürün seçilince satırın varsayılanları: satışta satış fiyatı, alışta alış fiyatı ve ürünün KDV oranı. */
export function productDefaults(
  type: InvoiceType,
  product: Pick<ProductRecord, 'salePrice' | 'purchasePrice' | 'vatRate'>
): Pick<InvoiceItemFormValues, 'unitPrice' | 'vatRate'> {
  const cents = type === 'SALES' ? product.salePrice : product.purchasePrice
  return { unitPrice: formatTL(cents, { symbol: false }), vatRate: product.vatRate }
}

/** Miktar metni: yalnızca rakam; boş veya geçersizse `null`. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim()
  return /^\d{1,7}$/.test(trimmed) ? Number(trimmed) : null
}

/** Birim fiyat metni (TL) -> kuruş; boş metin 0, geçersiz `null`. */
export function parseUnitPrice(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return 0
  const cents = tryParseTLToCents(trimmed)
  return cents !== null && cents >= 0 ? cents : null
}

export interface LiveTotals extends InvoiceSums {
  /** Her kalem için KDV dahil satır tutarı; geçersiz satır 0 sayılır. */
  lines: LineAmounts[]
}

const ZERO_LINE: LineAmounts = { net: 0, vatAmount: 0, lineTotal: 0 }

/** Canlı gösterim: geçersiz veya eksik satırlar 0 sayılır, hata kayıtta bildirilir. */
export function liveTotals(items: readonly InvoiceItemFormValues[]): LiveTotals {
  const lines = items.map((item) => {
    const quantity = parseQuantity(item.quantity)
    const unitPrice = parseUnitPrice(item.unitPrice)
    if (quantity === null || unitPrice === null) return ZERO_LINE
    const amounts = lineAmounts(quantity, unitPrice, item.vatRate)
    return amounts.net > MAX_LINE_NET ? ZERO_LINE : amounts
  })
  return { lines, ...sumLines(lines) }
}

export type ConvertResult =
  { ok: true; input: InvoiceInput } | { ok: false; fieldErrors: FormErrors }

const DATE_EXAMPLE = 'örnek: 06.11.2026'

/**
 * Form değerlerini şemaya uygun girdiye çevirir: tarihler ISO'ya, birim fiyat TL metninden
 * kuruşa, miktar metinden sayıya. Çevrilemeyen alanlar ve şema hataları alan bazında Türkçe döner.
 */
export function convertFormValues(values: InvoiceFormValues): ConvertResult {
  const errors: FormErrors = {}

  const issueDate = displayDateToIso(values.issueDate)
  if (issueDate === null)
    errors.issueDate = `Fatura tarihi geçerli bir tarih olmalı; ${DATE_EXAMPLE}`
  let dueDate: string | null = null
  if (values.dueDate.trim() !== '') {
    dueDate = displayDateToIso(values.dueDate)
    if (dueDate === null) errors.dueDate = `Vade tarihi geçerli bir tarih olmalı; ${DATE_EXAMPLE}`
  }

  const items = values.items.map((item, index) => {
    const quantity = parseQuantity(item.quantity)
    if (quantity === null)
      errors[`items.${String(index)}.quantity`] = 'Miktar en az 1 olan tam sayı olmalı'
    const unitPrice = parseUnitPrice(item.unitPrice)
    if (unitPrice === null) {
      errors[`items.${String(index)}.unitPrice`] =
        'Birim fiyat geçerli bir tutar olmalı; örnek: 1.250,50'
    } else if (quantity !== null && quantity * unitPrice > MAX_LINE_NET) {
      errors[`items.${String(index)}.unitPrice`] = 'Kalem tutarı çok büyük'
    }
    return {
      productId: item.productId ?? undefined,
      quantity: quantity ?? 0,
      unitPrice: unitPrice ?? 0,
      vatRate: item.vatRate
    }
  })

  const parsed = invoiceInputSchema.safeParse({
    invoiceNumber: values.invoiceNumber,
    type: values.type,
    accountPartyId: values.accountPartyId ?? undefined,
    issueDate: issueDate ?? '',
    dueDate,
    description: values.description,
    items
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join('.')
      // Çevrilemeyen alanlar için kendi (daha açıklayıcı) mesajımız korunur.
      if (key !== '' && !(key in errors)) errors[key] = issue.message
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors }
  if (!parsed.success) return { ok: false, fieldErrors: {} }
  return { ok: true, input: parsed.data }
}

const FORM_KEY =
  /^(type|accountPartyId|issueDate|dueDate|invoiceNumber|description|items)(\.\d+\.(productId|quantity|unitPrice|vatRate))?$/

/** Sunucudan dönen alan hatalarından forma bağlanabilenleri ayıklar (ilk mesaj). */
export function serverFieldErrors(fieldErrors: FieldErrors | undefined): FormErrors {
  const out: FormErrors = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if (FORM_KEY.test(key) && first) out[key] = first
  }
  return out
}

/** Bir kalemi sildikten sonra kalan satırların hata anahtarlarını yeniden numaralar. */
export function errorsAfterRemoving(errors: FormErrors, removedIndex: number): FormErrors {
  const out: FormErrors = {}
  for (const [key, message] of Object.entries(errors)) {
    const match = /^items\.(\d+)\.(.+)$/.exec(key)
    if (!match) {
      out[key] = message
      continue
    }
    const index = Number(match[1])
    if (index === removedIndex) continue
    out[`items.${String(index > removedIndex ? index - 1 : index)}.${match[2] ?? ''}`] = message
  }
  return out
}
