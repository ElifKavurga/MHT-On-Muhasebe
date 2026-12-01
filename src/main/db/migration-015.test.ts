import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runMigrations } from './migration-runner'
import { loadMigrations } from './migrations-loader'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, loadMigrations())
})
afterEach(() => {
  db.close()
})

const insert =
  (over: Record<string, unknown> = {}) =>
  (): void => {
    const row = {
      rule_code: 'TEST',
      severity: 'WARNING',
      entity_type: 'PRODUCT',
      entity_id: 1,
      dedupe_key: 'TEST:1',
      title: 'Başlık',
      reason: 'Gerekçe',
      resolved_at: null,
      ...over
    }
    db.prepare(
      `INSERT INTO Notification (rule_code, severity, entity_type, entity_id, dedupe_key, title, reason, resolved_at)
     VALUES (@rule_code, @severity, @entity_type, @entity_id, @dedupe_key, @title, @reason, @resolved_at)`
    ).run(row)
  }

describe('migration 015: Notification', () => {
  it('varsayılanlar: zaman damgaları dolar, okunmamış ve açık', () => {
    insert()()
    const row = db
      .prepare('SELECT created_at, updated_at, read_at, resolved_at FROM Notification')
      .get() as Record<string, string | null>
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(row.updated_at).toBe(row.created_at)
    expect(row.read_at).toBeNull()
    expect(row.resolved_at).toBeNull()
  })

  it('aynı anahtarla ikinci açık bildirim olamaz; kapanmış olanla birlikte yeniden açılabilir', () => {
    insert()()
    expect(insert()).toThrow(/UNIQUE/)
    db.prepare("UPDATE Notification SET resolved_at = '2026-12-01T00:00:00.000Z'").run()
    expect(insert()).not.toThrow()
    expect((db.prepare('SELECT COUNT(*) AS n FROM Notification').get() as { n: number }).n).toBe(2)
  })

  it('önem ve varlık türü kısıtlı; varlık türü ve kimliği birlikte dolu ya da boş', () => {
    expect(insert({ severity: 'LOW' })).toThrow(/CHECK/)
    expect(insert({ entity_type: 'USER', dedupe_key: 'a' })).toThrow(/CHECK/)
    expect(insert({ entity_type: null, dedupe_key: 'b' })).toThrow(/CHECK/)
    expect(insert({ entity_type: null, entity_id: null, dedupe_key: 'c' })).not.toThrow()
  })
})
