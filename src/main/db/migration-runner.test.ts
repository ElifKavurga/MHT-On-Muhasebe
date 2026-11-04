import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  type Migration,
  parseMigrationFileName,
  runMigrations,
  sortMigrations
} from './migration-runner'

let db: Database.Database

beforeEach(() => {
  db = new Database(':memory:')
})

afterEach(() => {
  db.close()
})

const versions = (): number[] =>
  (
    db.prepare('SELECT version FROM SchemaMigration ORDER BY version').all() as {
      version: number
    }[]
  ).map((r) => r.version)

const tableExists = (name: string): boolean =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
  undefined

const tableA: Migration = {
  version: 1,
  name: 'first',
  sql: 'CREATE TABLE A (id INTEGER PRIMARY KEY);'
}
const tableB: Migration = {
  version: 2,
  name: 'second',
  sql: 'CREATE TABLE B (id INTEGER PRIMARY KEY);'
}

describe('parseMigrationFileName', () => {
  it('sürüm ve adı ayırır', () => {
    expect(parseMigrationFileName('001_initial_schema.sql')).toEqual({
      version: 1,
      name: 'initial_schema'
    })
  })

  it('geçersiz adı reddeder', () => {
    expect(() => parseMigrationFileName('initial.sql')).toThrow()
    expect(() => parseMigrationFileName('001_initial.txt')).toThrow()
  })
})

describe('sortMigrations', () => {
  it('sürüme göre sıralar', () => {
    const sorted = sortMigrations([
      { version: 10, name: 'c', sql: '' },
      { version: 2, name: 'b', sql: '' },
      { version: 1, name: 'a', sql: '' }
    ])
    expect(sorted.map((m) => m.version)).toEqual([1, 2, 10])
  })

  it('aynı numarayı reddeder', () => {
    expect(() =>
      sortMigrations([
        { version: 1, name: 'a', sql: '' },
        { version: 1, name: 'b', sql: '' }
      ])
    ).toThrow(/Aynı numaralı/)
  })
})

describe('runMigrations', () => {
  it('migration listesi boş olsa da SchemaMigration tablosunu oluşturur', () => {
    expect(runMigrations(db, [])).toEqual([])
    expect(tableExists('SchemaMigration')).toBe(true)
  })

  it('numara sırasıyla uygular ve kaydeder', () => {
    expect(runMigrations(db, [tableB, tableA])).toEqual([1, 2])
    expect(versions()).toEqual([1, 2])
    expect(tableExists('A')).toBe(true)
    expect(tableExists('B')).toBe(true)
    const row = db.prepare('SELECT applied_at FROM SchemaMigration WHERE version = 1').get() as {
      applied_at: string
    }
    expect(row.applied_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })

  it('uygulanmış migration’ları tekrar çalıştırmaz', () => {
    runMigrations(db, [tableA, tableB])
    const before = db.prepare('SELECT * FROM SchemaMigration ORDER BY version').all()
    expect(runMigrations(db, [tableA, tableB])).toEqual([])
    expect(db.prepare('SELECT * FROM SchemaMigration ORDER BY version').all()).toEqual(before)
  })

  it('yalnızca yeni eklenen migration’ı uygular', () => {
    runMigrations(db, [tableA])
    expect(runMigrations(db, [tableA, tableB])).toEqual([2])
    expect(versions()).toEqual([1, 2])
  })

  it('hatalı migration’ı geri alır ve sonrakileri çalıştırmaz', () => {
    const broken: Migration = {
      version: 2,
      name: 'broken',
      sql: 'CREATE TABLE B (id INTEGER PRIMARY KEY); INSERT INTO YokTablo VALUES (1);'
    }
    const after: Migration = {
      version: 3,
      name: 'after',
      sql: 'CREATE TABLE C (id INTEGER PRIMARY KEY);'
    }
    expect(() => runMigrations(db, [tableA, broken, after])).toThrow(/2_broken/)
    expect(versions()).toEqual([1])
    expect(tableExists('A')).toBe(true)
    expect(tableExists('B')).toBe(false)
    expect(tableExists('C')).toBe(false)
  })

  it('hata düzeltilince kalan migration’lardan devam eder', () => {
    const broken: Migration = { version: 2, name: 'broken', sql: 'GEÇERLİ SQL DEĞİL;' }
    expect(() => runMigrations(db, [tableA, broken])).toThrow()
    expect(runMigrations(db, [tableA, tableB])).toEqual([2])
    expect(versions()).toEqual([1, 2])
  })
})
