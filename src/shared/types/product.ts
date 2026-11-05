/** Geçerli KDV oranları (yüzde). */
export const VAT_RATES = [0, 1, 10, 20] as const
export type VatRate = (typeof VAT_RATES)[number]

export const DEFAULT_VAT_RATE: VatRate = 20
export const DEFAULT_UNIT = 'ADET'

/** Sık kullanılan birimler; birim serbest metindir, listede olmayan değer de saklanabilir. */
export const COMMON_UNITS = ['ADET', 'KG', 'GR', 'LT', 'METRE', 'PAKET', 'KOLİ'] as const

/** Ürün kaydı (okuma modeli). Fiyatlar tam sayı kuruştur. */
export interface ProductRecord {
  id: number
  code: string | null
  name: string
  barcode: string | null
  unit: string
  vatRate: VatRate
  purchasePrice: number
  salePrice: number
  stockQuantity: number
  criticalStockLevel: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}
