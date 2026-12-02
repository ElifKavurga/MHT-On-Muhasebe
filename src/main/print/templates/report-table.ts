import { formatTL } from '@shared/utils/currency'
import { escapeHtml } from '../print-html'

/** Çıktı tablosunun bir sütunu: hücre metni düz metindir, burada kaçışlanır. */
export interface PrintColumn<Row> {
  header: string
  /** Sayı/tutar sütunu sağa hizalanır. */
  numeric?: boolean
  cell: (row: Row) => string
}

/** Tutar hücresi; sıfır tutar tireyle gösterilir (ekrandaki gibi okunaklı). */
export function moneyOrDash(cents: number | null): string {
  return cents === null || cents === 0 ? '—' : formatTL(cents)
}

/**
 * Basit çıktı tablosu. Başlık her sayfada tekrarlanır (thead); `totalRow` kalın son satır olarak
 * yazılır. Tüm hücreler kaçışlanır.
 */
export function renderTable<Row>(
  label: string,
  columns: readonly PrintColumn<Row>[],
  rows: readonly Row[],
  totalRow?: Row
): string {
  const head = columns
    .map((c) => `<th${c.numeric ? ' class="num"' : ''}>${escapeHtml(c.header)}</th>`)
    .join('')
  const line = (row: Row, total: boolean): string =>
    `<tr${total ? ' class="total-row"' : ''}>${columns
      .map((c) => `<td${c.numeric ? ' class="num"' : ''}>${escapeHtml(c.cell(row))}</td>`)
      .join('')}</tr>`
  const body = rows.map((r) => line(r, false))
  if (totalRow) body.push(line(totalRow, true))
  return `<table class="dense" aria-label="${escapeHtml(label)}">
  <thead><tr>${head}</tr></thead>
  <tbody>
    ${body.join('\n    ')}
  </tbody>
</table>`
}

/** Belge başlığı ve alt satırı (dönem, rapor tarihi gibi süzgeç bilgisi). */
export function renderHeading(title: string, subtitle: string): string {
  return `<h2>${escapeHtml(title)}</h2>
<p class="muted">${escapeHtml(subtitle)}</p>`
}

/** Etiket–tutar özeti (iki sütunlu kısa tablo). */
export function renderSummary(label: string, rows: readonly [string, string][]): string {
  return `<table class="totals" aria-label="${escapeHtml(label)}" style="margin-left: 0">
  ${rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td class="num">${escapeHtml(v)}</td></tr>`).join('\n  ')}
</table>`
}

/** Veri yoksa tablo yerine yazılan satır. */
export function renderEmpty(text: string): string {
  return `<p class="muted">${escapeHtml(text)}</p>`
}
