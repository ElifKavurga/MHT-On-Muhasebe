/** Klavye kısayolları tek merkezde tanımlanır; arayüz metinleri buradan okur. */
export const SHORTCUTS = {
  search: 'Ctrl+K',
  newRecord: 'Ctrl+N',
  save: 'Ctrl+S',
  confirm: 'Ctrl+Enter',
  close: 'Esc',
  print: 'Ctrl+P',
  help: 'F1',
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
