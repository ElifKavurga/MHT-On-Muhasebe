import type Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from './open-database'

let dir: string
let db: Database.Database | undefined

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-db-test-'))
})

afterEach(() => {
  db?.close()
  db = undefined
  rmSync(dir, { recursive: true, force: true })
})

describe('openDatabase', () => {
  it('WAL ve foreign_keys açık gelir', () => {
    db = openDatabase(join(dir, 'test.db'), [])
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('foreign key ihlalini reddeder', () => {
    const opened = openDatabase(join(dir, 'test.db'), [
      {
        version: 1,
        name: 'fk',
        sql: `CREATE TABLE P (id INTEGER PRIMARY KEY);
              CREATE TABLE C (id INTEGER PRIMARY KEY, p_id INTEGER NOT NULL REFERENCES P(id));`
      }
    ])
    db = opened
    expect(() => opened.prepare('INSERT INTO C (p_id) VALUES (99)').run()).toThrow(/FOREIGN KEY/)
  })

  it('bekleyen migration’ları açılışta uygular, yeniden açılışta atlar', () => {
    const path = join(dir, 'test.db')
    const migrations = [{ version: 1, name: 'a', sql: 'CREATE TABLE A (id INTEGER PRIMARY KEY);' }]
    openDatabase(path, migrations).close()
    const reopened = openDatabase(path, migrations)
    db = reopened
    const count = reopened.prepare('SELECT COUNT(*) AS c FROM SchemaMigration').get() as {
      c: number
    }
    expect(count.c).toBe(1)
  })

  it('migration hatasında hata verir', () => {
    expect(() =>
      openDatabase(join(dir, 'test.db'), [{ version: 1, name: 'bad', sql: 'GEÇERSİZ;' }])
    ).toThrow(/1_bad/)
  })
})
