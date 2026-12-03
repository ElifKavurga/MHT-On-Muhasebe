/** Klavye kısayolları tek merkezde tanımlanır; arayüz metinleri buradan okur. */
export const SHORTCUTS = {
  search: 'Ctrl+K',
  newRecord: 'Ctrl+N',
  save: 'Ctrl+S',
  confirm: 'Ctrl+Enter',
  close: 'Esc',
  /** Yazdırılabilir ekranda A4 önizlemeyi açar (oradan yazdırılır). */
  print: 'Ctrl+P',
  /** Yazdırılabilir ekranda belgeyi doğrudan PDF olarak kaydettirir. */
  printPdf: 'Ctrl+Shift+P',
  help: 'F1',
  /** Menü sırasıyla ilk dokuz sayfaya geçiş. */
  modules: 'Ctrl+1 … 9',
  /** Yan menüyü daraltır / açar. */
  toggleMenu: 'Ctrl+B',
  /** Ayrıntı penceresinde önceki/sonraki kayıt (denetim kaydı). */
  previousRecord: 'Alt+↑',
  nextRecord: 'Alt+↓'
} as const

/** `previousRecord`/`nextRecord` tuşu: Alt ile yukarı/aşağı ok. */
export function recordStep(e: { altKey: boolean; key: string }): -1 | 1 | null {
  if (!e.altKey) return null
  if (e.key === 'ArrowUp') return -1
  if (e.key === 'ArrowDown') return 1
  return null
}

/** `toggleMenu` tuşu: Ctrl+B; Shift/Alt/Meta'lı bileşim değil. */
export function isToggleMenuShortcut(e: {
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  key: string
}): boolean {
  return e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'b'
}

export type PrintShortcut = 'preview' | 'pdf'

/** `print` / `printPdf` tuşları: Ctrl+P önizleme, Ctrl+Shift+P doğrudan PDF; Alt/Meta'lı bileşim değil. */
export function printShortcut(e: {
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  key: string
}): PrintShortcut | null {
  if (!e.ctrlKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'p') return null
  return e.shiftKey ? 'pdf' : 'preview'
}

export type AppShortcut =
  { kind: 'search' } | { kind: 'help' } | { kind: 'newRecord' } | { kind: 'module'; index: number }

/**
 * Uygulama geneli kısayollar: Ctrl+K arama, Ctrl+N yeni kayıt, Ctrl+1..9 sayfaya geçiş (`index`
 * 0'dan başlar), F1 yardım. Shift/Alt/Meta'lı bileşimler komut değildir (AltGr = Ctrl+Alt).
 */
export function appShortcut(e: {
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  key: string
}): AppShortcut | null {
  if (e.shiftKey || e.altKey || e.metaKey) return null
  if (!e.ctrlKey) return e.key === 'F1' ? { kind: 'help' } : null
  const key = e.key.toLowerCase()
  if (key === 'k') return { kind: 'search' }
  if (key === 'n') return { kind: 'newRecord' }
  return /^[1-9]$/.test(key) ? { kind: 'module', index: Number(key) - 1 } : null
}
