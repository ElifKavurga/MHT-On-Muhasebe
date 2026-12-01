import type { PartyStatusFilter } from '@shared/schemas/party-summary'
import type {
  ProductSummaryReport,
  ProductSummaryRequest,
  ProductSummaryRow
} from '@shared/schemas/product-summary'
import type { IpcResult } from '@shared/types/ipc'
import { formatTL } from '@shared/utils/currency'

/** Ürün özeti sekmesinin görünüm modeli (FR-49). Miktarlar adet, tutarlar kuruştur. */

export const PRODUCT_STATUS_OPTIONS: readonly { value: PartyStatusFilter; label: string }[] = [
  { value: 'all', label: 'Aktif ve pasif' },
  { value: 'active', label: 'Yalnızca aktif' },
  { value: 'passive', label: 'Yalnızca pasif' }
]

export const PRODUCT_SUMMARY_LOAD_ERROR = 'Ürün özeti yüklenemedi'

export type ProductSummaryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; report: ProductSummaryReport }

interface ProductSummaryApi {
  getProductSummary: (request: ProductSummaryRequest) => Promise<IpcResult<ProductSummaryReport>>
}

export async function loadProductSummary(
  api: ProductSummaryApi,
  request: ProductSummaryRequest
): Promise<ProductSummaryState> {
  try {
    const result = await api.getProductSummary(request)
    return result.ok
      ? { status: 'ready', report: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: PRODUCT_SUMMARY_LOAD_ERROR }
  }
}

export interface ProductSummaryTableRow extends ProductSummaryRow {
  key: string
  label: string
}

export function productSummaryRows(report: ProductSummaryReport): ProductSummaryTableRow[] {
  return report.rows.map((r) => ({
    ...r,
    key: String(r.productId),
    label: `${r.code ? `${r.code} · ` : ''}${r.name}${r.isActive ? '' : ' (pasif)'}`
  }))
}

/** Stok durumu renk + metin için. */
export function stockStatus(row: Pick<ProductSummaryRow, 'closingStock' | 'isCritical'>): {
  tone: 'negative' | 'critical' | 'ok'
  text: string
} {
  if (row.closingStock < 0) return { tone: 'negative', text: 'Eksi stok' }
  return row.isCritical ? { tone: 'critical', text: 'Kritik' } : { tone: 'ok', text: 'Yeterli' }
}

/** Başlık özeti: "8 ürün · satış 12.000,00 ₺ · alış 4.000,00 ₺ (KDV hariç) · 2 kritik". */
export function productSummaryText(report: ProductSummaryReport): string {
  const { salesNet, purchaseNet, criticalCount } = report.totals
  const critical = criticalCount > 0 ? ` · ${String(criticalCount)} kritik` : ''
  return `${String(report.rows.length)} ürün · satış ${formatTL(salesNet)} · alış ${formatTL(purchaseNet)} (KDV hariç)${critical}`
}

let rememberedStatus: PartyStatusFilter = 'all'

export function getRememberedProductStatus(): PartyStatusFilter {
  return rememberedStatus
}

export function rememberProductStatus(status: PartyStatusFilter): void {
  rememberedStatus = status
}
