/**
 * Denetim kaydı ayrıntısını okunur anahtar-değer satırlarına çevirir. Ayrıntı JSON nesnesiyse her alan
 * bir satırdır (iç içe nesneler "üst › alt" adıyla açılır; tutar adlı alanlar kuruş kabul edilip TL
 * gösterilir); düz metinse tek "Ayrıntı" satırıdır. Ham JSON gösterilmez.
 */
import { formatTL } from './currency'

export interface DetailLine {
  label: string
  value: string
}

/** Kuruş tutar taşıdığı bilinen anahtarlar (kayıtlarda geçen adlar). */
const MONEY_KEY = /^(amount|tutar|total|grandTotal|balance|bakiye|openingBalance)$/i

function valueText(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Evet' : 'Hayır'
  if (typeof value === 'number') {
    return MONEY_KEY.test(key) && Number.isSafeInteger(value) ? formatTL(value) : String(value)
  }
  if (Array.isArray(value)) return value.map((v) => valueText(key, v)).join(', ')
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

function flatten(prefix: string, value: Record<string, unknown>, out: DetailLine[]): void {
  for (const [key, v] of Object.entries(value)) {
    const label = prefix ? `${prefix} › ${key}` : key
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      flatten(label, v as Record<string, unknown>, out)
    } else {
      out.push({ label, value: valueText(key, v) })
    }
  }
}

export function detailLines(details: string | null): DetailLine[] {
  if (details === null || details.trim() === '') return []
  const text = details.trim()
  if (text.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(text)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: DetailLine[] = []
        flatten('', parsed as Record<string, unknown>, out)
        return out
      }
    } catch {
      // Kesilmiş (500 karakter) veya bozuk JSON: düz metin olarak gösterilir.
    }
  }
  return [{ label: 'Ayrıntı', value: text }]
}

/** Tek satırlık özet (liste ve dışa aktarma): "anahtar: değer · …". */
export function detailSummary(details: string | null): string {
  return detailLines(details)
    .map((l) => (l.label === 'Ayrıntı' ? l.value : `${l.label}: ${l.value}`))
    .join(' · ')
}
