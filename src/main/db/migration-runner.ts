import type Database from 'better-sqlite3'

export interface Migration {
  version: number
  name: string
  sql: string
}

const FILE_NAME_PATTERN = /^(\d+)_(.+)\.sql$/

/** `001_init.sql` biçimindeki dosya adından sürüm numarasını ve adı çıkarır. */
export function parseMigrationFileName(fileName: string): { version: number; name: string } {
  const match = FILE_NAME_PATTERN.exec(fileName)
  if (!match) throw new Error(`Geçersiz migration dosya adı: ${fileName}`)
  return { version: Number(match[1]), name: match[2] as string }
}

/** Sürüme göre sıralar; aynı numaralı iki dosya varsa hata verir. */
export function sortMigrations(migrations: Migration[]): Migration[] {
  const sorted = [...migrations].sort((a, b) => a.version - b.version)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]?.version === sorted[i - 1]?.version) {
      throw new Error(`Aynı numaralı birden fazla migration var: ${sorted[i]?.version}`)
    }
  }
  return sorted
}

export interface SchemaState {
  /** `SchemaMigration`'daki uygulanmış sürümler. */
  applied: Set<number>
  /** Veritabanında henüz hiçbir tablo ve uygulanmış migration yok (yeni dosya). */
  empty: boolean
}

/** Şemanın durumunu yalnızca okuyarak çıkarır; `SchemaMigration` tablosu yoksa oluşturmaz. */
export function readSchemaState(db: Database.Database): SchemaState {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .pluck()
    .all() as string[]
  const applied = new Set(
    tables.includes('SchemaMigration')
      ? (db.prepare('SELECT version FROM SchemaMigration').pluck().all() as number[])
      : []
  )
  return { applied, empty: applied.size === 0 && tables.every((t) => t === 'SchemaMigration') }
}

/**
 * Uygulanmamış migration'ları numara sırasıyla çalıştırır.
 * Her migration kendi transaction'ında yürür; hata olursa o migration geri alınır.
 * Yeni uygulanan sürümleri döndürür.
 */
export function runMigrations(db: Database.Database, migrations: Migration[]): number[] {
  db.exec(
    `CREATE TABLE IF NOT EXISTS SchemaMigration (
       version INTEGER PRIMARY KEY,
       applied_at TEXT NOT NULL
     )`
  )

  const { applied } = readSchemaState(db)
  const record = db.prepare('INSERT INTO SchemaMigration (version, applied_at) VALUES (?, ?)')
  const appliedNow: number[] = []

  for (const migration of sortMigrations(migrations)) {
    if (applied.has(migration.version)) continue
    const apply = db.transaction(() => {
      db.exec(migration.sql)
      record.run(migration.version, new Date().toISOString())
    })
    try {
      apply()
    } catch (err) {
      throw new Error(
        `Migration ${migration.version}_${migration.name} uygulanamadı: ${
          err instanceof Error ? err.message : String(err)
        }`,
        { cause: err }
      )
    }
    appliedNow.push(migration.version)
  }
  return appliedNow
}
