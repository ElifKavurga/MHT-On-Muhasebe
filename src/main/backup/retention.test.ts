import { describe, expect, it } from 'vitest'
import type { BackupKind } from '@shared/constants/backup'
import {
  DEFAULT_RETENTION,
  parseRetentionSetting,
  planRetention,
  type RetentionEntry,
  weekKey
} from './retention'

// Pazartesi 30.11.2026 12:00 yerel saat.
const NOW = new Date(2026, 10, 30, 12, 0)
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

let nextId = 1
function entry(ageMs: number, kind: BackupKind = 'HOURLY'): RetentionEntry {
  return { id: nextId++, kind, createdAt: new Date(NOW.getTime() - ageMs) }
}

function removedIds(entries: RetentionEntry[]): number[] {
  return planRetention(entries, NOW).remove
}

describe('weekKey', () => {
  it.each([
    [new Date(2026, 10, 30, 0, 0), '2026-11-30'], // pazartesi
    [new Date(2026, 11, 6, 23, 59), '2026-11-30'], // pazar, aynı hafta
    [new Date(2026, 10, 29, 23, 59), '2026-11-23'], // pazar, önceki hafta
    [new Date(2027, 0, 1, 10, 0), '2026-12-28'] // yıl geçişi
  ])('%s → %s', (date, key) => {
    expect(weekKey(date)).toBe(key)
  })
})

describe('planRetention', () => {
  it('boş liste: hiçbir şey silinmez', () => {
    expect(planRetention([], NOW)).toEqual({ keep: [], remove: [] })
  })

  it('son 7 gündeki tüm otomatik yedekler saklanır', () => {
    const entries = [entry(HOUR), entry(3 * DAY), entry(7 * DAY - 1), entry(2 * DAY, 'SHUTDOWN')]
    expect(removedIds(entries)).toEqual([])
  })

  it('7 günden eski ve 8 haftadan yeni olanlarda her haftanın yalnızca en yenisi kalır', () => {
    // Pazartesi 16.11 – pazar 22.11 haftası: 8, 10 ve 12 gün önce.
    const newestOfWeek = entry(8 * DAY)
    const older1 = entry(10 * DAY)
    const older2 = entry(12 * DAY, 'SHUTDOWN')
    // Bir önceki hafta (9.11 – 15.11): 16 gün önce, tek yedek.
    const onlyOfWeek = entry(16 * DAY)
    const recent = entry(HOUR)

    const plan = planRetention([older1, recent, onlyOfWeek, newestOfWeek, older2], NOW)
    expect(plan.remove.sort()).toEqual([older1.id, older2.id].sort())
    expect(plan.keep).toEqual(expect.arrayContaining([newestOfWeek.id, onlyOfWeek.id, recent.id]))
  })

  it('8 haftadan eski otomatik yedekler silinir', () => {
    const recent = entry(HOUR)
    const old = entry(8 * 7 * DAY + HOUR)
    const veryOld = entry(400 * DAY, 'SHUTDOWN')
    expect(removedIds([recent, old, veryOld]).sort()).toEqual([old.id, veryOld.id].sort())
  })

  it('sınır: tam 7 gün önceki saklanır, 8 haftalık sınırın içindeki haftalık kopya saklanır', () => {
    const atDailyLimit = entry(7 * DAY)
    const insideWeekly = entry(8 * 7 * DAY - HOUR)
    expect(removedIds([atDailyLimit, insideWeekly])).toEqual([])
  })

  it('el ile alınan (MANUAL) yedekler yaşı ne olursa olsun silinmez', () => {
    const recent = entry(HOUR)
    const oldManual = entry(500 * DAY, 'MANUAL')
    const manualSameWeek = entry(10 * DAY, 'MANUAL')
    const autoSameWeek = entry(9 * DAY)
    const plan = planRetention([recent, oldManual, manualSameWeek, autoSameWeek], NOW)
    expect(plan.remove).toEqual([])
  })

  it('el ile alınan yedek haftalık seçimde otomatik yedeğin yerini tutmaz', () => {
    const manual = entry(8 * DAY, 'MANUAL')
    const auto = entry(9 * DAY)
    expect(removedIds([entry(HOUR), manual, auto])).toEqual([])
  })

  it('geri yükleme öncesi (PRE_RESTORE) yedeklerden en yeni 5 tanesi kalır', () => {
    const pre = [1, 2, 3, 4, 5, 6, 7].map((d) => entry(d * DAY, 'PRE_RESTORE'))
    const plan = planRetention(pre, NOW)
    expect(plan.keep).toEqual(pre.slice(0, 5).map((e) => e.id))
    expect(plan.remove).toEqual(pre.slice(5).map((e) => e.id))
  })

  it('en yeni otomatik yedek çok eski olsa bile silinmez (uygulama uzun süre açılmadıysa)', () => {
    const lastBackup = entry(200 * DAY)
    const older = entry(300 * DAY)
    expect(removedIds([older, lastBackup])).toEqual([older.id])
  })

  it('tek yedek: saklanır', () => {
    const only = entry(30 * DAY)
    expect(planRetention([only], NOW)).toEqual({ keep: [only.id], remove: [] })
  })

  it('ayarlanmış politika uygulanır (2 gün, 1 hafta)', () => {
    const recent = entry(HOUR)
    const threeDays = entry(3 * DAY)
    const fourDays = entry(4 * DAY)
    const plan = planRetention([recent, threeDays, fourDays], NOW, {
      ...DEFAULT_RETENTION,
      keepAllDays: 2,
      keepWeeklyWeeks: 1
    })
    // 3 ve 4 gün önce aynı haftada (23.11 – 29.11): yalnızca yenisi kalır.
    expect(plan.remove).toEqual([fourDays.id])
  })
})

describe('parseRetentionSetting', () => {
  it.each([
    [null, 7],
    ['', 7],
    ['abc', 7],
    ['-3', 7],
    ['0', 7],
    ['1000', 7],
    ['14', 14],
    [' 30 ', 30]
  ])('%s → %s', (value, expected) => {
    expect(parseRetentionSetting(value, 7, 1, 365)).toBe(expected)
  })
})
