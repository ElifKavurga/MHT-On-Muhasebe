/**
 * Tarih yardımcıları. Zaman damgaları veritabanında UTC ISO 8601 (`...Z`) saklanır;
 * gösterimde Türkiye saatine (Europe/Istanbul) çevrilir. Fatura tarihi gibi takvim günleri
 * saat dilimi içermeyen "YYYY-MM-DD" metni olarak tutulur ve dönüştürülmeden gösterilir.
 */

export const APP_TIME_ZONE = 'Europe/Istanbul'

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/

const partsFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

interface DateParts {
  year: string
  month: string
  day: string
  hour: string
  minute: string
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

function parseDateOnly(value: string): { year: string; month: string; day: string } | null {
  const match = DATE_ONLY.exec(value)
  if (!match) return null
  const [, year = '', month = '', day = ''] = match
  if (!isRealDate(Number(year), Number(month), Number(day))) {
    throw new RangeError(`Geçersiz tarih: ${value}`)
  }
  return { year, month, day }
}

function instantParts(value: string): DateParts {
  if (!INSTANT.test(value)) throw new RangeError(`Geçersiz tarih: ${value}`)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new RangeError(`Geçersiz tarih: ${value}`)
  const parts: Record<string, string> = {}
  for (const part of partsFormat.formatToParts(date)) parts[part.type] = part.value
  return {
    year: parts['year'] ?? '',
    month: parts['month'] ?? '',
    day: parts['day'] ?? '',
    hour: parts['hour'] ?? '',
    minute: parts['minute'] ?? ''
  }
}

/** "2026-11-04" veya UTC zaman damgası -> "04.11.2026". Boş değer için boş metin döner. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  const dateOnly = parseDateOnly(value)
  const { year, month, day } = dateOnly ?? instantParts(value)
  return `${day}.${month}.${year}`
}

/**
 * UTC zaman damgası -> Türkiye saatiyle "04.11.2026 17:30". Saat bilgisi olmayan
 * "YYYY-MM-DD" değeri yalnızca tarih olarak gösterilir.
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return ''
  if (parseDateOnly(value)) return formatDate(value)
  const { year, month, day, hour, minute } = instantParts(value)
  return `${day}.${month}.${year} ${hour}:${minute}`
}

/** Zaman damgasının Türkiye saatine göre takvim günü: "2026-11-04T21:30:00Z" -> "2026-11-05". */
export function toDateOnly(value: string): string {
  const dateOnly = parseDateOnly(value)
  const { year, month, day } = dateOnly ?? instantParts(value)
  return `${year}-${month}-${day}`
}

/** Tarih seçicinin verdiği yerel `Date` -> "YYYY-MM-DD" (yerel gün alanlarından). */
export function dateToDateOnly(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new RangeError('Geçersiz tarih')
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** "YYYY-MM-DD" -> tarih seçici için yerel gece yarısı `Date`. */
export function dateOnlyToDate(value: string): Date {
  const parsed = parseDateOnly(value)
  if (!parsed) throw new RangeError(`Geçersiz tarih: ${value}`)
  return new Date(Number(parsed.year), Number(parsed.month) - 1, Number(parsed.day))
}
