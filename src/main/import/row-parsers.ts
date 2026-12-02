import type { ImportTemplateKind } from '@shared/constants/import-templates'
import { accountPartyInputSchema, type AccountPartyInput } from '@shared/schemas/account-party'
import { productInputSchema, type ProductInput } from '@shared/schemas/product'
import type { ACCOUNT_PARTY_TYPES } from '@shared/types/account-party'
import { normalizeHeader } from '@shared/utils/import-mapping'

export interface RowIssue {
  /** Şablon sütun dizini. */
  column: number
  message: string
}

export type ParsedRow =
  { kind: 'product'; input: ProductInput } | { kind: 'account-party'; input: AccountPartyInput }

const PRODUCT_FIELDS = [
  'code',
  'name',
  'barcode',
  'unit',
  'vatRate',
  'purchasePrice',
  'salePrice',
  'criticalStockLevel'
] as const
const PARTY_FIELDS = [
  'code',
  'name',
  'type',
  'taxOffice',
  'taxNumber',
  'phone',
  'email',
  'address',
  'paymentTermDays',
  'creditLimit'
] as const

/**
 * Lira metnini kuruşa çevirir: "1250,50", "1.250,50", "1250.5", "₺ 1.250 TL". Virgül varsa
 * ondalık ayırıcıdır, noktalar binliktir; virgül yoksa tek nokta ondalık, "1.250" gibi üç haneli
 * gruplar binliktir. En fazla 2 ondalık; aksi halde null. Kayan nokta kullanılmaz.
 */
export function parseLiraToKurus(text: string): number | null {
  let t = text.replace(/[₺\s]|TL$/gi, '')
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t)
  if (!m) return null
  const kurus = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(kurus) ? kurus : null
}

/** "20", "%20", "20,0" gibi tam sayı metni; değilse null. */
export function parseWhole(text: string): number | null {
  const m = /^%?\s*(\d+)(?:[.,]0+)?$/.exec(text.trim())
  return m ? Number(m[1]) : null
}

const TYPE_BY_LABEL: Record<string, (typeof ACCOUNT_PARTY_TYPES)[number]> = {
  musteri: 'CUSTOMER',
  tedarikci: 'SUPPLIER',
  musterivetedarikci: 'BOTH',
  ikisi: 'BOTH'
}

function money(cells: string[], i: number, label: string, issues: RowIssue[]): number | undefined {
  const text = cells[i] ?? ''
  if (text === '') return undefined
  const v = parseLiraToKurus(text)
  if (v === null) {
    issues.push({
      column: i,
      message: `${label} sayı olmalı ve en fazla 2 ondalık içermeli; örnek: 1250,50`
    })
    return undefined
  }
  return v
}

function whole(cells: string[], i: number, label: string, issues: RowIssue[]): number | undefined {
  const text = cells[i] ?? ''
  if (text === '') return undefined
  const v = parseWhole(text)
  if (v === null) {
    issues.push({ column: i, message: `${label} tam sayı olmalı; örnek: 20` })
    return undefined
  }
  return v
}

/**
 * Eşlenmiş satırı (şablon sütunu sırasında metinler) gerçek ürün/cari şemasından geçirir.
 * Dönüştürme hataları ve şema hataları şablon sütun dizinine bağlanır; hiç hata yoksa girdi döner.
 */
export function parseRow(
  kind: ImportTemplateKind,
  cells: string[]
): { row: ParsedRow | null; issues: RowIssue[] } {
  const issues: RowIssue[] = []
  const at = (i: number): string => cells[i] ?? ''
  if (kind === 'product') {
    const raw: Record<string, unknown> = {}
    for (const i of [0, 1, 2, 3]) if (at(i) !== '') raw[PRODUCT_FIELDS[i] ?? ''] = at(i)
    const vat = whole(cells, 4, 'KDV oranı', issues)
    const purchase = money(cells, 5, 'Alış fiyatı', issues)
    const sale = money(cells, 6, 'Satış fiyatı', issues)
    const critical = whole(cells, 7, 'Kritik stok', issues)
    if (vat !== undefined) raw.vatRate = vat
    if (purchase !== undefined) raw.purchasePrice = purchase
    if (sale !== undefined) raw.salePrice = sale
    if (critical !== undefined) raw.criticalStockLevel = critical
    const parsed = productInputSchema.safeParse(raw)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const column = PRODUCT_FIELDS.indexOf(
          String(issue.path[0]) as (typeof PRODUCT_FIELDS)[number]
        )
        if (column !== -1 && !issues.some((x) => x.column === column)) {
          issues.push({ column, message: issue.message })
        }
      }
    }
    return {
      row: parsed.success && issues.length === 0 ? { kind, input: parsed.data } : null,
      issues
    }
  }
  const raw: Record<string, unknown> = {
    code: at(0),
    name: at(1),
    taxOffice: at(3),
    taxNumber: at(4),
    phone: at(5),
    email: at(6),
    address: at(7)
  }
  const type = TYPE_BY_LABEL[normalizeHeader(at(2))]
  if (at(2) !== '' && !type) {
    issues.push({
      column: 2,
      message: 'Cari türü Müşteri, Tedarikçi veya Müşteri ve tedarikçi olmalı'
    })
  }
  raw.type = type
  raw.paymentTermDays = whole(cells, 8, 'Vade günü', issues) ?? 0
  raw.creditLimit = money(cells, 9, 'Kredi limiti', issues) ?? 0
  const parsed = accountPartyInputSchema.safeParse(raw)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const column = PARTY_FIELDS.indexOf(String(issue.path[0]) as (typeof PARTY_FIELDS)[number])
      if (column !== -1 && !issues.some((x) => x.column === column)) {
        issues.push({ column, message: issue.message })
      }
    }
  }
  return {
    row: parsed.success && issues.length === 0 ? { kind, input: parsed.data } : null,
    issues
  }
}
