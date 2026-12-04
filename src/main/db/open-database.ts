import Database from 'better-sqlite3'
import { assertIntegrity, DatabaseCorruptError, isCorruptionError } from './integrity'
import { type Migration, runMigrations } from './migration-runner'
import { backupBeforeMigration, type PreMigrationBackupOptions } from './pre-migration-backup'
import { assertSchemaNotNewer } from './schema-version'

/**
 * Dosyayı açar; WAL ve foreign_keys ayarlanır, bütünlük kontrolü yapılır, bekleyen migration'lar
 * uygulanır. Şeması uygulamanınkinden yeni dosyaya dokunulmaz (`DatabaseTooNewError`). `backup`
 * verilirse dolu veritabanında migration'lardan önce yedek alınır; alınamazsa
 * `PreMigrationBackupError` fırlatılır. Bozuk dosyada `DatabaseCorruptError` fırlatılır. Bu
 * hataların hiçbirinde migration çalışmaz.
 */
export function openDatabase(
  path: string,
  migrations: Migration[],
  backup?: PreMigrationBackupOptions
): Database.Database {
  assertSchemaNotNewer(path, migrations)
  const db = new Database(path)
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    assertIntegrity(db)
    if (backup) backupBeforeMigration(db, migrations, backup)
    runMigrations(db, migrations)
  } catch (err) {
    db.close()
    throw isCorruptionError(err) ? new DatabaseCorruptError({ cause: err }) : err
  }
  return db
}
