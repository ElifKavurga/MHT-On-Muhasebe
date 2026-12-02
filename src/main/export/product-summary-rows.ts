import type { ProductSummaryRow } from '@shared/schemas/product-summary'
import type { ExportColumn } from './export-format'

/** Ürün özetinin dışa aktarma sütunları; tutarlar KDV hariç. */
export const PRODUCT_SUMMARY_COLUMNS: readonly ExportColumn<ProductSummaryRow>[] = [
  { header: 'Stok kodu', type: 'text', value: (r) => r.code, width: 12 },
  { header: 'Ürün', type: 'text', value: (r) => r.name, width: 32 },
  { header: 'Birim', type: 'text', value: (r) => r.unit, width: 8 },
  { header: 'Durum', type: 'text', value: (r) => (r.isActive ? 'Aktif' : 'Pasif'), width: 8 },
  { header: 'Dönem başı stok', type: 'number', value: (r) => r.openingStock },
  { header: 'Giriş', type: 'number', value: (r) => r.stockIn },
  { header: 'Çıkış', type: 'number', value: (r) => r.stockOut },
  { header: 'Dönem sonu stok', type: 'number', value: (r) => r.closingStock },
  { header: 'Kritik seviye', type: 'number', value: (r) => r.criticalLevel },
  {
    header: 'Stok durumu',
    type: 'text',
    value: (r) => (r.isCritical ? 'Kritik' : 'Yeterli'),
    width: 10
  },
  { header: 'Satış miktarı', type: 'number', value: (r) => r.salesQty },
  { header: 'Satış (KDV hariç)', type: 'money', value: (r) => r.salesNet },
  { header: 'Alış miktarı', type: 'number', value: (r) => r.purchaseQty },
  { header: 'Alış (KDV hariç)', type: 'money', value: (r) => r.purchaseNet },
  { header: 'Satış maliyeti', type: 'money', value: (r) => r.cost },
  { header: 'Brüt kâr', type: 'money', value: (r) => r.grossProfit },
  { header: 'Maliyeti kayıtlı olmayan satış', type: 'money', value: (r) => r.unknownCostNet }
]
