import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../db/migration-runner'
import { loadMigrations } from '../db/migrations-loader'
import { NotificationEvaluator } from './evaluator'
import type { AnyNotificationRule, NotificationRule, RuleFinding } from './rule'

/**
 * S6-A4.1: kural altyapısı. Gerçek kurallar S6-A4.2/4.3'te; burada örnek (test) kurallarla değerlendirici
 * sınanır: yeni bulgu, sürme, güncelleme, önem yükselmesi, kapanma, yeniden açılma, hata yalıtımı,
 * transaction geri alma ve gerekçe zorunluluğu.
 */

let db: Database.Database
let now: Date

/** Örnek kural: `items` içindeki her değer eşiği aşarsa bulgu üretir. */
interface Item {
  id: number
  value: number
}
let items: Item[]
const threshold = 10

const sampleRule: NotificationRule<Item[]> = {
  code: 'SAMPLE',
  load: () => items,
  evaluate: (data, ctx) =>
    data
      .filter((i) => i.value > threshold)
      .map<RuleFinding>((i) => ({
        severity: i.value > threshold * 2 ? 'CRITICAL' : 'WARNING',
        entityType: 'PRODUCT',
        entityId: i.id,
        key: String(i.id),
        title: `Ürün ${String(i.id)} eşiği aştı`,
        reason: `Değer ${String(i.value)}, eşik ${String(threshold)} (${ctx.today})`
      }))
}

const evaluator = (
  rules: readonly AnyNotificationRule[] = [sampleRule],
  bookkeeping?: <T>(fn: () => T) => T
): NotificationEvaluator =>
  new NotificationEvaluator(db, {
    rules,
    now: () => now,
    context: () => ({ today: now.toISOString().slice(0, 10), setting: () => null }),
    ...(bookkeeping ? { bookkeeping } : {})
  })

type Row = {
  id: number
  rule_code: string
  severity: string
  entity_id: number | null
  dedupe_key: string
  reason: string
  read_at: string | null
  resolved_at: string | null
}
const rows = (): Row[] => db.prepare('SELECT * FROM Notification ORDER BY id').all() as Row[]

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
  now = new Date('2026-12-01T09:00:00Z')
  items = []
})
afterEach(() => {
  db.close()
})

describe('NotificationEvaluator', () => {
  it('bulgu yoksa bildirim yok', () => {
    items = [{ id: 1, value: 5 }]
    expect(evaluator().run()).toEqual({ created: 0, updated: 0, resolved: 0, failedRules: [] })
    expect(rows()).toEqual([])
  })

  it('yeni bulgu gerekçeli bildirim olur; anahtar kural koduyla birleşir', () => {
    items = [{ id: 1, value: 15 }]
    expect(evaluator().run().created).toBe(1)
    expect(rows()[0]).toMatchObject({
      rule_code: 'SAMPLE',
      severity: 'WARNING',
      entity_id: 1,
      dedupe_key: 'SAMPLE:1',
      reason: 'Değer 15, eşik 10 (2026-12-01)',
      read_at: null,
      resolved_at: null
    })
  })

  it('koşul sürdükçe tekrar çalıştırmak çift kayıt üretmez', () => {
    items = [{ id: 1, value: 15 }]
    const e = evaluator()
    e.run()
    expect(e.run()).toEqual({ created: 0, updated: 0, resolved: 0, failedRules: [] })
    expect(rows()).toHaveLength(1)
  })

  it('gerekçe değişirse güncellenir, okundu korunur; önem yükselirse yeniden okunmamış olur', () => {
    items = [{ id: 1, value: 15 }]
    const e = evaluator()
    e.run()
    db.prepare("UPDATE Notification SET read_at = '2026-12-01T10:00:00.000Z'").run()
    items = [{ id: 1, value: 16 }]
    expect(e.run().updated).toBe(1)
    expect(rows()[0]).toMatchObject({
      reason: 'Değer 16, eşik 10 (2026-12-01)',
      severity: 'WARNING'
    })
    expect(rows()[0]?.read_at).not.toBeNull()
    items = [{ id: 1, value: 25 }]
    e.run()
    expect(rows()[0]).toMatchObject({ severity: 'CRITICAL', read_at: null })
  })

  it('koşul ortadan kalkınca bildirim kapanır (silinmez); yeniden oluşursa yeni bildirim açılır', () => {
    items = [
      { id: 1, value: 15 },
      { id: 2, value: 12 }
    ]
    const e = evaluator()
    e.run()
    items = [{ id: 2, value: 12 }]
    now = new Date('2026-12-02T09:00:00Z')
    expect(e.run().resolved).toBe(1)
    expect(rows().map((r) => [r.dedupe_key, r.resolved_at])).toEqual([
      ['SAMPLE:1', '2026-12-02T09:00:00.000Z'],
      ['SAMPLE:2', null]
    ])
    items = [
      { id: 1, value: 15 },
      { id: 2, value: 12 }
    ]
    expect(e.run().created).toBe(1)
    expect(rows().filter((r) => r.dedupe_key === 'SAMPLE:1')).toHaveLength(2)
  })

  it('hata veren kural atlanır; açık bildirimleri kapanmaz, diğer kurallar çalışır', () => {
    items = [{ id: 1, value: 15 }]
    const broken: NotificationRule<null> = {
      code: 'BROKEN',
      load: () => null,
      evaluate: () => {
        throw new Error('bozuk')
      }
    }
    db.prepare(
      "INSERT INTO Notification (rule_code, severity, dedupe_key, title, reason) VALUES ('BROKEN', 'INFO', 'BROKEN:x', 't', 'r')"
    ).run()
    const result = evaluator([broken, sampleRule]).run()
    expect(result).toMatchObject({ created: 1, resolved: 0, failedRules: ['BROKEN'] })
    expect(rows().find((r) => r.rule_code === 'BROKEN')?.resolved_at).toBeNull()
  })

  it('gerekçesiz bulgu kabul edilmez (kural hata sayılır)', () => {
    const silent: NotificationRule<null> = {
      code: 'SILENT',
      load: () => null,
      evaluate: () => [
        { severity: 'INFO', entityType: null, entityId: null, key: 'k', title: 't', reason: '  ' }
      ]
    }
    expect(evaluator([silent]).run().failedRules).toEqual(['SILENT'])
    expect(rows()).toEqual([])
  })

  it('aynı turda aynı anahtar iki kez gelirse tek bildirim', () => {
    items = [
      { id: 1, value: 15 },
      { id: 1, value: 15 }
    ]
    expect(evaluator().run().created).toBe(1)
  })

  it('tek transaction: yazma sırasında veritabanı hatası olursa önceki yazmalar da geri alınır', () => {
    items = [{ id: 1, value: 15 }]
    evaluator().run()
    const before = rows()
    // İkinci kuralın yazması sırasında veritabanı hatası (ör. disk dolu) taklit edilir.
    db.exec(`CREATE TEMP TRIGGER fail_after BEFORE INSERT ON Notification
             WHEN NEW.rule_code = 'AFTER' BEGIN SELECT RAISE(ABORT, 'disk dolu'); END`)
    items = [{ id: 2, value: 15 }] // SAMPLE: 1 kapanır, 2 açılır — sonra AFTER hata verir
    const after: NotificationRule<null> = {
      code: 'AFTER',
      load: () => null,
      evaluate: () => [
        { severity: 'INFO', entityType: null, entityId: null, key: 'x', title: 't', reason: 'r' }
      ]
    }
    expect(() => evaluator([sampleRule, after]).run()).toThrow('disk dolu')
    expect(rows()).toEqual(before)
  })

  it('önem düşerse (ör. kritikten uyarıya) okundu durumu korunur', () => {
    items = [{ id: 1, value: 25 }]
    const e = evaluator()
    e.run()
    db.prepare("UPDATE Notification SET read_at = '2026-12-01T10:00:00.000Z'").run()
    items = [{ id: 1, value: 15 }]
    expect(e.run().updated).toBe(1)
    expect(rows()[0]).toMatchObject({ severity: 'WARNING', read_at: '2026-12-01T10:00:00.000Z' })
  })

  it('kural hatası günlüğe yalnızca kural koduyla yazılır (veri yazılmaz)', () => {
    const warn = vi.fn()
    const leaky: NotificationRule<null> = {
      code: 'LEAKY',
      load: () => null,
      evaluate: () => {
        throw new Error('Müşteri Ahmet 12.000,00 ₺')
      }
    }
    new NotificationEvaluator(db, {
      rules: [leaky],
      now: () => now,
      context: () => ({ today: '2026-12-01', setting: () => null }),
      log: { info: vi.fn(), warn, error: vi.fn() }
    }).run()
    expect(warn).toHaveBeenCalledTimes(1)
    const [message] = warn.mock.calls[0] as [string, unknown]
    expect(message).toBe('Uyarı kuralı çalışmadı: LEAKY')
    expect(message).not.toContain('Ahmet')
  })

  it('runIfChanged: veri ve gün değişmediyse kurallar yeniden çalışmaz; değişince çalışır', () => {
    items = [{ id: 1, value: 15 }]
    let loads = 0
    const counted: NotificationRule<Item[]> = {
      ...sampleRule,
      load: () => {
        loads++
        return items
      }
    }
    const e = evaluator([counted])
    expect(e.runIfChanged()).toMatchObject({ created: 1 })
    expect(e.runIfChanged()).toBeNull() // kendi yazmaları sayılmaz
    expect(e.runIfChanged()).toBeNull()
    expect(loads).toBe(1)
    // Okundu işaretleme (veri değişikliği) yeniden değerlendirmeyi tetikler.
    db.prepare("UPDATE Notification SET read_at = '2026-12-01T10:00:00.000Z'").run()
    expect(e.runIfChanged()).toEqual({ created: 0, updated: 0, resolved: 0, failedRules: [] })
    expect(loads).toBe(2)
    // Gün değişince veri değişmese de çalışır (vade günleri ilerler).
    now = new Date('2026-12-02T09:00:00Z')
    expect(e.runIfChanged()).not.toBeNull()
    expect(loads).toBe(3)
  })

  it('yazmalar verilen bookkeeping işleviyle sarılır', () => {
    items = [{ id: 1, value: 15 }]
    const wrap = vi.fn((fn: () => unknown) => fn())
    evaluator([sampleRule], wrap as <T>(fn: () => T) => T).run()
    expect(wrap).toHaveBeenCalledTimes(1)
    expect(rows()).toHaveLength(1)
  })
})
