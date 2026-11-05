import { productInputSchema, type ProductInput } from '@shared/schemas/product'
import type { FieldErrors } from '@shared/types/ipc'
import {
  COMMON_UNITS,
  DEFAULT_UNIT,
  DEFAULT_VAT_RATE,
  type ProductRecord,
  type VatRate
} from '@shared/types/product'
import { formatTL, tryParseTLToCents } from '@shared/utils/currency'

/** Formdaki ham değerler: fiyatlar TL metni, eşik metin; kuruş dönüşümü gönderirken yapılır. */
export interface ProductFormValues {
  code: string
  name: string
  barcode: string
  unit: string
  vatRate: VatRate
  /** TL metni, örn. "1.250,50". */
  purchasePrice: string
  salePrice: string
  criticalStockLevel: string
}

export type ProductFormField = keyof ProductFormValues

export const EMPTY_PRODUCT_FORM_VALUES: ProductFormValues = {
  code: '',
  name: '',
  barcode: '',
  unit: DEFAULT_UNIT,
  vatRate: DEFAULT_VAT_RATE,
  purchasePrice: '0,00',
  salePrice: '0,00',
  criticalStockLevel: '0'
}

export type ProductFormMode = { mode: 'create' } | { mode: 'edit'; record: ProductRecord }

const FIELDS = Object.keys(EMPTY_PRODUCT_FORM_VALUES) as ProductFormField[]

export function isProductFormField(name: string): name is ProductFormField {
  return (FIELDS as string[]).includes(name)
}

/** Ekleme modunda boş form, düzenleme modunda mevcut kayıt değerleri. Stok miktarı forma alınmaz. */
export function toFormValues(target: ProductFormMode): ProductFormValues {
  if (target.mode === 'create') return { ...EMPTY_PRODUCT_FORM_VALUES }
  const r = target.record
  return {
    code: r.code ?? '',
    name: r.name,
    barcode: r.barcode ?? '',
    unit: r.unit,
    vatRate: r.vatRate,
    purchasePrice: formatTL(r.purchasePrice, { symbol: false }),
    salePrice: formatTL(r.salePrice, { symbol: false }),
    criticalStockLevel: String(r.criticalStockLevel)
  }
}

export function formTitle(target: ProductFormMode): string {
  return target.mode === 'create' ? 'Yeni ürün/stok' : 'Ürün düzenle'
}

export function codeHint(target: ProductFormMode): string {
  return target.mode === 'create'
    ? 'Boş bırakırsanız otomatik verilir (örn. STK-0001)'
    : 'Boş bırakırsanız mevcut kod korunur'
}

export function successMessage(target: ProductFormMode): string {
  return target.mode === 'create' ? 'Ürün eklendi' : 'Ürün güncellendi'
}

/** Birim seçenekleri: sık kullanılanlar; kayıttaki birim listede yoksa o da eklenir. */
export function unitOptions(currentUnit: string): { value: string; label: string }[] {
  const units: string[] = [...COMMON_UNITS]
  if (currentUnit !== '' && !units.includes(currentUnit)) units.push(currentUnit)
  return units.map((u) => ({ value: u, label: u }))
}

export type ConvertResult =
  | { ok: true; input: ProductInput }
  | { ok: false; fieldErrors: Partial<Record<ProductFormField, string>> }

function parsePrice(
  text: string,
  label: string,
  errors: Partial<Record<ProductFormField, string>>,
  field: ProductFormField
): number {
  const trimmed = text.trim()
  if (trimmed === '') return 0
  const cents = tryParseTLToCents(trimmed)
  if (cents === null) {
    errors[field] = `${label} geçerli bir tutar olmalı; örnek: 1.250,50`
    return 0
  }
  return cents
}

/**
 * Form değerlerini şemaya uygun girdiye çevirir: fiyatlar TL metninden kuruşa, eşik metinden
 * sayıya. Çevrilemeyen alanlar ve şema hataları alan bazında Türkçe mesaj döner.
 */
export function convertFormValues(values: ProductFormValues): ConvertResult {
  const errors: Partial<Record<ProductFormField, string>> = {}
  const purchasePrice = parsePrice(values.purchasePrice, 'Alış fiyatı', errors, 'purchasePrice')
  const salePrice = parsePrice(values.salePrice, 'Satış fiyatı', errors, 'salePrice')

  const levelText = values.criticalStockLevel.trim()
  const level = levelText === '' ? 0 : /^\d+$/.test(levelText) ? Number(levelText) : Number.NaN
  if (Number.isNaN(level)) errors.criticalStockLevel = 'Kritik stok seviyesi tam sayı olmalı'

  const parsed = productInputSchema.safeParse({
    ...values,
    purchasePrice,
    salePrice,
    criticalStockLevel: Number.isNaN(level) ? 0 : level
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0])
      if (isProductFormField(key) && !errors[key]) errors[key] = issue.message
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors }
  if (!parsed.success) return { ok: false, fieldErrors: {} }
  return { ok: true, input: parsed.data }
}

/** Sunucudan dönen alan hatalarından forma bağlanabilenleri ayıklar (ilk mesaj). */
export function serverFieldErrors(
  fieldErrors: FieldErrors | undefined
): Partial<Record<ProductFormField, string>> {
  const out: Partial<Record<ProductFormField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const first = messages[0]
    if (isProductFormField(key) && first) out[key] = first
  }
  return out
}
