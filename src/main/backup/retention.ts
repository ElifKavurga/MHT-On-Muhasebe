import { BackupKind } from '@shared/constants/backup'

export interface RetentionPolicy {
  /** Bu kadar günden yeni otomatik yedeklerin hepsi saklanır. */
  keepAllDays: number
  /** Bu kadar haftaya kadar her hafta için en yeni otomatik yedek saklanır. */
  keepWeeklyWeeks: number
  /** Geri yükleme öncesi (PRE_RESTORE) yedeklerden en yeni kaç tanesi saklanır. */
  keepPreRestore: number
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  keepAllDays: 7,
  keepWeeklyWeeks: 8,
  keepPreRestore: 5
}

export interface RetentionEntry {
  id: number
  kind: BackupKind
  createdAt: Date
}

export interface RetentionPlan {
  keep: number[]
  remove: number[]
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Yerel saate göre yedeğin ait olduğu haftanın pazartesisi (YYYY-MM-DD). */
export function weekKey(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`
}

function newestFirst(a: RetentionEntry, b: RetentionEntry): number {
  return b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id
}

/**
 * Hangi yedeklerin saklanıp hangilerinin silineceğine karar verir (saf fonksiyon; dosyaya dokunmaz).
 * - MANUAL: kullanıcı bilerek aldığı için hiç silinmez.
 * - PRE_RESTORE: en yeni `keepPreRestore` tanesi saklanır.
 * - HOURLY, SHUTDOWN (otomatik): son `keepAllDays` günün hepsi; `keepWeeklyWeeks` haftaya kadar
 *   her haftanın (pazartesi başlangıçlı) en yeni yedeği; daha eskiler silinir.
 * En yeni otomatik yedek, yaşı ne olursa olsun her zaman saklanır.
 */
export function planRetention(
  entries: RetentionEntry[],
  now: Date,
  policy: RetentionPolicy = DEFAULT_RETENTION
): RetentionPlan {
  const keep = new Set<number>()
  const nowMs = now.getTime()
  const allUntil = nowMs - policy.keepAllDays * DAY_MS
  const weeklyUntil = nowMs - policy.keepWeeklyWeeks * 7 * DAY_MS

  const preRestore = entries.filter((e) => e.kind === BackupKind.PRE_RESTORE).sort(newestFirst)
  for (const e of preRestore.slice(0, Math.max(0, policy.keepPreRestore))) keep.add(e.id)

  for (const e of entries) if (e.kind === BackupKind.MANUAL) keep.add(e.id)

  const automatic = entries
    .filter((e) => e.kind === BackupKind.HOURLY || e.kind === BackupKind.SHUTDOWN)
    .sort(newestFirst)
  const keptWeeks = new Set<string>()
  for (const e of automatic) {
    const t = e.createdAt.getTime()
    if (t >= allUntil) {
      keep.add(e.id)
      continue
    }
    if (t < weeklyUntil) continue
    const week = weekKey(e.createdAt)
    if (keptWeeks.has(week)) continue
    keptWeeks.add(week)
    keep.add(e.id)
  }
  const newestAutomatic = automatic[0]
  if (newestAutomatic) keep.add(newestAutomatic.id)

  const remove = entries.filter((e) => !keep.has(e.id)).map((e) => e.id)
  return { keep: entries.filter((e) => keep.has(e.id)).map((e) => e.id), remove }
}

/** Ayar değerini sınırlar içinde tam sayıya çevirir; geçersizse varsayılanı döndürür. */
export function parseRetentionSetting(
  value: string | null,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === null || !/^\d{1,4}$/.test(value.trim())) return fallback
  const n = Number(value.trim())
  return n >= min && n <= max ? n : fallback
}
