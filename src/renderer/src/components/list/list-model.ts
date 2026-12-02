/** Ortak liste bileşeninin (AppList) saf yardımcıları: durum, satır işlemi, tıklama ve klavye kuralları. */

/** Liste ekranının dört durumu; her ekranda yükleniyor / hata / boş / dolu ayrı gösterilir. */
export type ListViewState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; items: T[]; total: number }

/** Satırın sağındaki "⋯" menüsündeki bir işlem. Tüm satırlarda aynı hizada, aynı yerde durur. */
export interface RowAction<T> {
  key: string
  label: string
  /** Kırmızı (geri alınması zor işlem) gösterilir. */
  danger?: boolean
  /** Verilirse işlem önce onay penceresi sorar (ör. pasife alma). */
  confirm?: { title: string; description?: string; okText: string }
  onSelect: (row: T) => void
}

export interface ListPagination {
  page: number
  pageSize: number
  pageSizeOptions: readonly number[]
  onChange: (page: number, pageSize: number) => void
}

export interface ListLabels {
  /** "Cariler yükleniyor" */
  loading: string
  /** "Henüz cari kaydı bulunmuyor" */
  emptyTitle: string
  emptyHint: string
  /** "Aramaya uyan cari bulunamadı" */
  emptyFilteredTitle: string
  emptyFilteredHint: string
  /** Toplam satırındaki ad: "Toplam 15 cari". */
  totalNoun: string
  /** Hata kutusundaki "ne yapılacak" cümlesi. */
  errorHint: string
}

/** Satırdaki bu öğelere tıklamak satırı (detayı) açmaz: düğme, bağlantı, alan, menü. */
export const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="menuitem"], [role="menu"], .mht-row-actions, .ant-dropdown, .ant-checkbox-wrapper'

/** Tıklanan öğe (ya da üst öğelerinden biri) etkileşimli mi? Satır tıklamasını yok saymak için. */
export function isInteractiveTarget(
  target: { closest?: (selector: string) => unknown } | null
): boolean {
  if (!target || typeof target.closest !== 'function') return false
  return target.closest(INTERACTIVE_SELECTOR) !== null
}

/** Odaktaki satırda Enter veya Boşluk detayı açar. */
export function isRowOpenKey(e: { key: string }): boolean {
  return e.key === 'Enter' || e.key === ' '
}

/** Menüde gösterilecek işlem yoksa "⋯" düğmesi hiç çizilmez. */
export function hasActions<T>(actions: readonly RowAction<T>[]): boolean {
  return actions.length > 0
}

/** Menü anahtarından işlemi bulur; bilinmeyen anahtar için `undefined`. */
export function findAction<T>(
  actions: readonly RowAction<T>[],
  key: string
): RowAction<T> | undefined {
  return actions.find((a) => a.key === key)
}

/** Toplam satırı: "Toplam 15 cari". */
export function totalText(total: number, noun: string): string {
  return `Toplam ${String(total)} ${noun}`
}
