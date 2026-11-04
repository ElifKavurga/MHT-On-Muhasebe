import type Database from 'better-sqlite3'

/** `Setting` tablosuna yalnızca SQL erişimi; iş kuralı ve transaction servis katmanındadır. */
export class SettingRepository {
  private readonly selectStmt: Database.Statement<[string], { value: string }>
  private readonly upsertStmt: Database.Statement<[string, string, string]>

  constructor(db: Database.Database) {
    this.selectStmt = db.prepare('SELECT value FROM Setting WHERE key = ?')
    this.upsertStmt = db.prepare(
      `INSERT INTO Setting (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
  }

  get(key: string): string | null {
    return this.selectStmt.get(key)?.value ?? null
  }

  set(key: string, value: string): void {
    this.upsertStmt.run(key, value, new Date().toISOString())
  }
}
