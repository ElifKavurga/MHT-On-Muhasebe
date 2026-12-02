import type { BulkPriceRequest } from '@shared/schemas/price-list'
import type { IpcRequest } from '@shared/ipc/contract'
import type { ProductRecord } from '@shared/types/product'
import type { IpcResult } from '@shared/types/ipc'
import { tryParseTLToCents } from '@shared/utils/currency'

/** Fiyat listeleri ve toplu fiyat güncelleme pencerelerinin modeli (S7-A5.3). Tutarlar kuruştur. */

export const PRICE_LIST_LOAD_ERROR = 'Fiyat listeleri yüklenemedi'
export const PRODUCTS_LOAD_ERROR = 'Ürünler yüklenemedi'
const PAGE = 200
const MAX_PAGES = 10

export interface ProductOption {
  id: number
  label: string
  salePrice: number
}

interface ProductApi {
  list: (request: {
    isActive: true
    page: number
    pageSize: number
  }) => Promise<IpcResult<{ items: ProductRecord[]; total: number }>>
}

/** Tüm aktif ürünler (en fazla 2000), sayfa sayfa. */
export async function loadProductOptions(
  api: ProductApi
): Promise<{ ok: true; options: ProductOption[] } | { ok: false; message: string }> {
  try {
    const options: ProductOption[] = []
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const r = await api.list({ isActive: true, page, pageSize: PAGE })
      if (!r.ok) return { ok: false, message: r.message }
      for (const p of r.data.items) {
        options.push({
          id: p.id,
          label: `${p.code ? `${p.code} · ` : ''}${p.name}`,
          salePrice: p.salePrice
        })
      }
      if (options.length >= r.data.total || r.data.items.length === 0) break
    }
    return { ok: true, options }
  } catch {
    return { ok: false, message: PRODUCTS_LOAD_ERROR }
  }
}

// --- Liste formu -------------------------------------------------------------------------

export interface ListRowValues {
  productId: number
  label: string
  priceText: string
}

export interface ListFormValues {
  id?: number
  name: string
  isActive: boolean
  rows: ListRowValues[]
  partyIds: number[]
}

export const EMPTY_LIST_FORM: ListFormValues = { name: '', isActive: true, rows: [], partyIds: [] }

export interface ListFormErrors {
  name?: string
  /** Ürün kimliğine göre satır hatası. */
  rows: Record<number, string>
}

export type ListConversion =
  { ok: true; request: IpcRequest<'price-list:save'> } | { ok: false; errors: ListFormErrors }

export function convertListForm(values: ListFormValues): ListConversion {
  const errors: ListFormErrors = { rows: {} }
  const name = values.name.trim()
  if (name.length < 2) errors.name = 'Liste adı en az 2 karakter olmalı'
  const items: { productId: number; price: number }[] = []
  for (const row of values.rows) {
    const price = tryParseTLToCents(row.priceText)
    if (price === null || price < 0 || row.priceText.trim() === '') {
      errors.rows[row.productId] = 'Fiyatı 12,50 gibi girin'
    } else {
      items.push({ productId: row.productId, price })
    }
  }
  if (errors.name !== undefined || Object.keys(errors.rows).length > 0) return { ok: false, errors }
  return {
    ok: true,
    request: {
      ...(values.id === undefined ? {} : { id: values.id }),
      name,
      isActive: values.isActive,
      items,
      partyIds: values.partyIds
    }
  }
}

// --- Toplu güncelleme --------------------------------------------------------------------

export interface BulkValues {
  /** `card` veya liste kimliği. */
  target: 'card' | number
  productIds: number[]
  mode: 'percent' | 'amount'
  valueText: string
  rounding: 'kurus' | 'lira'
}

export const INITIAL_BULK: BulkValues = {
  target: 'card',
  productIds: [],
  mode: 'percent',
  valueText: '',
  rounding: 'kurus'
}

export interface BulkErrors {
  productIds?: string
  valueText?: string
}

/** "10,5" → 1050; "-5" → -500 (yüzde × 100). En çok iki ondalık. Geçersizse null. */
export function parsePercentBp(text: string): number | null {
  const match = /^([+-])?(\d+)(?:,(\d{1,2}))?$/.exec(text.trim())
  if (!match) return null
  const bp = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0') || '0')
  return match[1] === '-' ? -bp : bp
}

export type BulkConversion =
  { ok: true; request: BulkPriceRequest } | { ok: false; errors: BulkErrors }

export function convertBulk(values: BulkValues, apply: boolean): BulkConversion {
  const errors: BulkErrors = {}
  if (values.productIds.length === 0) errors.productIds = 'En az bir ürün seçin'
  const value =
    values.mode === 'percent'
      ? parsePercentBp(values.valueText)
      : tryParseTLToCents(values.valueText)
  if (value === null || values.valueText.trim() === '') {
    errors.valueText =
      values.mode === 'percent'
        ? 'Yüzdeyi 10 veya -5,5 gibi girin (eksi indirimdir)'
        : 'Tutarı 2,50 veya -2,50 gibi girin (eksi azaltır)'
  }
  if (errors.productIds !== undefined || errors.valueText !== undefined || value === null) {
    return { ok: false, errors }
  }
  return {
    ok: true,
    request: {
      target:
        values.target === 'card' ? { kind: 'card' } : { kind: 'list', priceListId: values.target },
      productIds: values.productIds,
      mode: values.mode,
      value,
      rounding: values.rounding,
      apply
    }
  }
}

export function bulkNotice(count: number, target: 'card' | 'list'): string {
  return `${String(count)} ürünün ${target === 'card' ? 'kart satış fiyatı' : 'liste fiyatı'} güncellendi`
}
