import Database from 'better-sqlite3'
import { assertIntegrity, DatabaseCorruptError, isCorruptionError } from './integrity'
import { type Migration, runMigrations } from './migration-runner'

/**
 * Dosyayı açar; WAL ve foreign_keys ayarlanır, bütünlük kontrolü yapılır, bekleyen migration'lar
 * uygulanır. Bozuk dosyada `DatabaseCorruptError` fırlatılır ve migration çalışmaz.
 */
export function openDatabase(path: string, migrations: Migration[]): Database.Database {
  const db = new Database(path)
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    assertIntegrity(db)
    runMigrations(db, migrations)
  } catch (err) {
    db.close()
    throw isCorruptionError(err) ? new DatabaseCorruptError({ cause: err }) : err
  }
  return db
}
