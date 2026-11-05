import type { NavKey } from '@renderer/components/layout/nav-items'

export type QuickActionKey = 'yeni-fatura' | 'yeni-cari' | 'tahsilat-odeme' | 'yeni-urun'

export interface QuickAction {
  key: QuickActionKey
  label: string
  /** Tıklanınca açılacak sayfa. Formlar ilgili sprintlerde bağlanır. */
  target: NavKey
  primary: boolean
}

/** Hızlı işlem düğmeleri; şimdilik yalnızca ilgili sayfaya gider. */
export const QUICK_ACTIONS: readonly QuickAction[] = [
  { key: 'yeni-fatura', label: 'Yeni fatura', target: 'faturalar', primary: true },
  { key: 'yeni-cari', label: 'Yeni cari', target: 'cariler', primary: false },
  { key: 'tahsilat-odeme', label: 'Tahsilat/ödeme ekle', target: 'kasa-banka', primary: false },
  { key: 'yeni-urun', label: 'Yeni ürün/stok', target: 'urun-stok', primary: false }
]

/** Düğme anahtarından hedef sayfayı bulur. */
export function quickActionTarget(key: QuickActionKey): NavKey {
  const action = QUICK_ACTIONS.find((a) => a.key === key)
  if (!action) throw new Error(`Bilinmeyen hızlı işlem: ${key}`)
  return action.target
}
