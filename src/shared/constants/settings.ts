/** Satışta stok yetersizse: '0' = engelle (varsayılan), '1' = eksiye düşmeye izin ver. */
export const ALLOW_NEGATIVE_STOCK_KEY = 'allow_negative_stock'

export function isNegativeStockAllowed(value: string | null): boolean {
  return value === '1'
}
