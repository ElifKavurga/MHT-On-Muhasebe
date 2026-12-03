import { type InvoiceDetail, invoiceInputSchema, type InvoiceInput } from '@shared/schemas/invoice'
import type { AccountPartyRecord, AccountPartyType } from '@shared/types/account-party'
import type { FieldErrors } from '@shared/types/ipc'
import { INVOICE_TYPE_LABELS, type InvoiceType } from '@shared/types/invoice'
import { DEFAULT_VAT_RATE, type ProductRecord } from '@shared/types/product'
import { dateToDateOnly, formatDate } from '@shared/utils/date'
import { formatTL, tryParseTLToCents } from '@shared/utils/currency'
import { type InvoiceCalc, MAX_LINE_NET, computeInvoice } from '@shared/utils/invoice-calc'
import { displayDateToIso } from '@renderer/pages/invoices/invoices-list-model'

/** Formdaki ham kalem: miktar ve birim fiyat metindir (birim fiyat TL, örn. "1.250,50"). */
export interface InvoiceItemFormValues {
  productId: number | null
  quantity: string
  unitPrice: string
  /** Kalem iskontosu, TL metni. */
  discountAmount: string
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
  /** Fatura genel iskontosu, TL metni. */
  discountTotal: string
  items: InvoiceItemFormValues[]
}

/** Hata anahtarı: `type`, `accountPartyId`, `items` veya `items.2.quantity` gibi. */
export type FormErrors = Record<string, string>

export function emptyItem(): InvoiceItemFormValues {
  return {
    productId: null,
    quantity: '1',
    unitPrice: '0,00',
    discountAmount: '0,00',
    vatRate: DEFAULT_VAT_RATE
  }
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
    discountTotal: '0,00',
    items: [emptyItem()]
  }
}

export const NUMBER_HINT = 'Boş bırakırsanız otomatik verilir (örn. SAT-2026-0001)'
export const SAVE_FAILED_MESSAGE = 'Fatura kaydedilemedi. Tekrar deneyin.'
export const LOOKUP_FAILED_MESSAGE = 'Cari ve ürün listeleri yüklenemedi. Tekrar deneyin.'

/**
 * Pencerenin açılış hedefi: yeni fatura veya mevcut bir taslağı düzenleme. Cariden açılan yeni
 * fatura (`accountPartyId` verilmiş) türü ve cariyi kilitler: başka cari veya tür seçilemez.
 */
export type InvoiceFormTarget =
  | { mode: 'create'; type?: InvoiceType; accountPartyId?: number; accountPartyName?: string }
  | { mode: 'edit'; invoice: InvoiceDetail }

/** Cariden açılan yeni faturada tür ve cari değiştirilemez. */
export function isPartyLocked(target: InvoiceFormTarget): boolean {
  return target.mode === 'create' && target.accountPartyId !== undefined
}

export function formTitle(target: InvoiceFormTarget = { mode: 'create' }): string {
  if (target.mode === 'edit') return 'Taslak faturayı düzenle'
  if (target.accountPartyName && target.type)
    return `Yeni ${INVOICE_TYPE_LABELS[target.type].toLocaleLowerCase('tr')} faturası: ${target.accountPartyName}`
  return 'Yeni fatura'
}

export const DRAFT_SAVE_FAILED_MESSAGE = 'Taslak kaydedilemedi. Tekrar deneyin.'

export function draftSuccessMessage(mode: InvoiceFormTarget['mode']): string {
  return mode === 'edit' ? 'Taslak fatura güncellendi' : 'Taslak fatura kaydedildi'
}

/** Kayıtlı taslağı forma doldurur: tarihler `GG.AA.YYYY`, tutarlar TL metni. */
export function toFormValues(invoice: InvoiceDetail): InvoiceFormValues {
  return {
    type: invoice.type,
    accountPartyId: invoice.accountPartyId,
    issueDate: formatDate(invoice.issueDate),
    dueDate: invoice.dueDate ? formatDate(invoice.dueDate) : '',
    invoiceNumber: invoice.invoiceNumber ?? '',
    description: invoice.description ?? '',
    discountTotal: formatTL(invoice.discountTotal, { symbol: false }),
    items: invoice.items.map((item) => ({
      productId: item.productId,
      quantity: String(item.quantity),
      unitPrice: formatTL(item.unitPrice, { symbol: false }),
      discountAmount: formatTL(item.discountAmount, { symbol: false }),
      vatRate: item.vatRate
    }))
  }
}

/** Hedefe göre formun başlangıç değerleri. */
export function valuesFor(target: InvoiceFormTarget): InvoiceFormValues {
  if (target.mode === 'edit') return toFormValues(target.invoice)
  const values = initialValues()
  return {
    ...values,
    type: target.type ?? values.type,
    accountPartyId: target.accountPartyId ?? values.accountPartyId
  }
}

export function successMessage(
  invoiceNumber: string | null,
  mode: InvoiceFormTarget['mode'] = 'create'
): string {
  const done = mode === 'edit' ? 'onaylandı' : 'oluşturuldu'
  return invoiceNumber ? `${invoiceNumber} numaralı fatura ${done}` : `Fatura ${done}`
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
  product: Pick<ProductRecord, 'salePrice' | 'purchasePrice' | 'vatRate'>,
  /** Satışta carinin fiyat listesindeki fiyat (kuruş); varsa kart fiyatının yerine önerilir. */
  listPrice: number | null = null
): Pick<InvoiceItemFormValues, 'unitPrice' | 'vatRate'> {
  const cents = type === 'SALES' ? (listPrice ?? product.salePrice) : product.purchasePrice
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

export interface LiveTotals {
  /** Her kalem için KDV dahil satır tutarı (genel iskonto payı düşülmüş); geçersiz satır 0 sayılır. */
  lines: number[]
  grossTotal: number
  /** Kalem + genel iskonto. */
  discountTotal: number
  subtotal: number
  vatTotal: number
  grandTotal: number
}

/** İskonto metni (TL) -> kuruş; boş metin 0, geçersiz `null`. */
export function parseDiscount(text: string): number | null {
  return parseUnitPrice(text)
}

/**
 * Canlı gösterim: geçersiz veya eksik değerler 0 sayılır (hata kayıtta bildirilir). Hesap
 * sunucudakiyle aynı fonksiyondur; kalem iskontosu kalem tutarını, genel iskonto kalemlerin
 * iskontolu toplamını aşıyorsa o iskonto gösterimde 0 sayılır.
 */
export function liveTotals(
  items: readonly InvoiceItemFormValues[],
  generalDiscountText = '0,00'
): LiveTotals {
  const calcItems = items.map((item) => {
    const quantity = parseQuantity(item.quantity)
    const unitPrice = parseUnitPrice(item.unitPrice)
    if (quantity === null || unitPrice === null || quantity * unitPrice > MAX_LINE_NET) {
      return { quantity: 0, unitPrice: 0, vatRate: item.vatRate, discountAmount: 0 }
    }
    const discount = parseDiscount(item.discountAmount) ?? 0
    return {
      quantity,
      unitPrice,
      vatRate: item.vatRate,
      discountAmount: discount > quantity * unitPrice ? 0 : discount
    }
  })
  const afterItem = calcItems.reduce(
    (sum, c) => sum + c.quantity * c.unitPrice - c.discountAmount,
    0
  )
  const requested = parseDiscount(generalDiscountText) ?? 0
  const result = computeInvoice(calcItems, requested > afterItem ? 0 : requested)
  if (!result.ok) return emptyTotals(items.length)
  const c: InvoiceCalc = result.value
  return {
    lines: c.items.map((i) => i.lineTotal),
    grossTotal: c.grossTotal,
    discountTotal: c.discountTotal,
    subtotal: c.subtotal,
    vatTotal: c.vatTotal,
    grandTotal: c.grandTotal
  }
}

function emptyTotals(count: number): LiveTotals {
  return {
    lines: Array.from({ length: count }, () => 0),
    grossTotal: 0,
    discountTotal: 0,
    subtotal: 0,
    vatTotal: 0,
    grandTotal: 0
  }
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
    const discountAmount = parseDiscount(item.discountAmount)
    if (discountAmount === null) {
      errors[`items.${String(index)}.discountAmount`] =
        'Kalem iskontosu geçerli bir tutar olmalı; örnek: 50,00'
    }
    return {
      productId: item.productId ?? undefined,
      quantity: quantity ?? 0,
      unitPrice: unitPrice ?? 0,
      discountAmount: discountAmount ?? 0,
      vatRate: item.vatRate
    }
  })
  const discountTotal = parseDiscount(values.discountTotal)
  if (discountTotal === null) {
    errors.discountTotal = 'Genel iskonto geçerli bir tutar olmalı; örnek: 50,00'
  }
  // İskonto sınırları sunucudakiyle aynı fonksiyonla denetlenir; tutarlar çevrilemediyse atlanır.
  if (Object.keys(errors).length === 0) {
    const check = computeInvoice(items, discountTotal ?? 0)
    if (!check.ok) {
      if (check.error.kind === 'item-discount') {
        errors[`items.${String(check.error.index)}.discountAmount`] =
          'Kalem iskontosu kalem tutarını aşamaz'
      } else if (check.error.kind === 'general-discount') {
        errors.discountTotal = 'Genel iskonto kalemlerin toplamını aşamaz'
      }
    }
  }

  const parsed = invoiceInputSchema.safeParse({
    invoiceNumber: values.invoiceNumber,
    type: values.type,
    accountPartyId: values.accountPartyId ?? undefined,
    issueDate: issueDate ?? '',
    dueDate,
    description: values.description,
    discountTotal: discountTotal ?? 0,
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
  /^(type|accountPartyId|issueDate|dueDate|invoiceNumber|description|discountTotal|items)(\.\d+\.(productId|quantity|unitPrice|discountAmount|vatRate))?$/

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
