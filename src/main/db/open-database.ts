import Database from 'better-sqlite3'
import { type Migration, runMigrations } from './migration-runner'

/** Dosyayı açar; WAL ve foreign_keys ayarlanır, bekleyen migration'lar uygulanır. */
export function openDatabase(path: string, migrations: Migration[]): Database.Database {
  const db = new Database(path)
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    runMigrations(db, migrations)
  } catch (err) {
    db.close()
    throw err
  }
  return db
}
