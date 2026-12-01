/**
 * Dönem yardımcıları. Tarihler saat dilimi içermeyen "YYYY-MM-DD" metnidir; aralık uçları dahildir.
 * Hesaplar UTC takvim günleriyle yapılır, böylece yaz/kış saati kayması olmaz.
 */

export interface DateRange {
  startDate: string
  endDate: string
}

const DAY_MS = 86_400_000

function toUtc(value: string): Date {
  return new Date(`${value}T00:00:00Z`)
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function lastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

/** Verilen günün içinde bulunduğu takvim ayı: "2026-12-15" -> 2026-12-01 … 2026-12-31. */
export function monthRange(day: string): DateRange {
  const d = toUtc(day)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  return {
    startDate: fromUtc(new Date(Date.UTC(year, month, 1))),
    endDate: fromUtc(new Date(Date.UTC(year, month, lastDayOfMonth(year, month))))
  }
}

/**
 * Ay başından bugüne karşılaştırması için geçen ayın aynı günleri: "2026-12-15" -> 2026-11-01 …
 * 2026-11-15. Geçen ay daha kısaysa son günüyle sınırlanır ("2026-03-31" -> 2026-02-01 … 2026-02-28).
 */
export function previousMonthToDate(day: string): DateRange {
  const d = toUtc(day)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth() - 1
  const prevYear = new Date(Date.UTC(year, month, 1)).getUTCFullYear()
  const prevMonth = new Date(Date.UTC(year, month, 1)).getUTCMonth()
  const endDay = Math.min(d.getUTCDate(), lastDayOfMonth(prevYear, prevMonth))
  return {
    startDate: fromUtc(new Date(Date.UTC(prevYear, prevMonth, 1))),
    endDate: fromUtc(new Date(Date.UTC(prevYear, prevMonth, endDay)))
  }
}

/**
 * Karşılaştırma için hemen önceki dönem. Aralık tam takvim aylarından oluşuyorsa aynı sayıda
 * önceki takvim ayı (Aralık -> Kasım, ilk çeyrek -> önceki yılın son çeyreği); değilse aynı
 * gün sayısında, başlangıçtan bir gün önce biten aralık.
 */
export function previousPeriod({ startDate, endDate }: DateRange): DateRange {
  const start = toUtc(startDate)
  const end = toUtc(endDate)
  const startsOnFirst = start.getUTCDate() === 1
  const endsOnLast = end.getUTCDate() === lastDayOfMonth(end.getUTCFullYear(), end.getUTCMonth())
  if (startsOnFirst && endsOnLast) {
    const months =
      (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      (end.getUTCMonth() - start.getUTCMonth()) +
      1
    const prevStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - months, 1))
    const prevEnd = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 0))
    return { startDate: fromUtc(prevStart), endDate: fromUtc(prevEnd) }
  }
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1
  const prevEnd = new Date(start.getTime() - DAY_MS)
  const prevStart = new Date(prevEnd.getTime() - (days - 1) * DAY_MS)
  return { startDate: fromUtc(prevStart), endDate: fromUtc(prevEnd) }
}

/**
 * Bugünün ayı dahil son `count` takvim ayı, en eskiden: ("2026-12-15", 3) -> 2026-10 … 2026-12.
 * Aralık ilk ayın ilk gününden bu ayın son gününe kadardır.
 */
export function lastMonths(day: string, count: number): { months: string[] } & DateRange {
  const d = toUtc(day)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  const months: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    months.push(fromUtc(new Date(Date.UTC(year, month - i, 1))).slice(0, 7))
  }
  return {
    months,
    startDate: fromUtc(new Date(Date.UTC(year, month - count + 1, 1))),
    endDate: monthRange(day).endDate
  }
}

/** "2026-12-30" + 3 -> "2027-01-02". */
export function addDays(day: string, days: number): string {
  return fromUtc(new Date(toUtc(day).getTime() + days * DAY_MS))
}

/** `to` - `from` gün sayısı; `to` önceyse negatif. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS)
}
