export type QuickActionKey = 'yeni-fatura' | 'yeni-cari' | 'tahsilat-odeme' | 'yeni-urun'

export interface QuickAction {
  key: QuickActionKey
  label: string
  primary: boolean
}

/** Hızlı işlem düğmeleri; her biri ilgili formu ana sayfanın üzerinde açar. */
export const QUICK_ACTIONS: readonly QuickAction[] = [
  { key: 'yeni-fatura', label: 'Yeni fatura', primary: true },
  { key: 'yeni-cari', label: 'Yeni cari', primary: false },
  { key: 'tahsilat-odeme', label: 'Tahsilat/ödeme ekle', primary: false },
  { key: 'yeni-urun', label: 'Yeni ürün/stok', primary: false }
]
