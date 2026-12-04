import type Database from 'better-sqlite3'
import { BackupFailureReason, PRE_UPDATE_BACKUP_LABEL } from '@shared/constants/backup'
import { BackupFailedError, createBackupSnapshotSync } from '../backup/backup-engine'
import { type Logger, noopLogger } from '../logging/file-logger'
import { type Migration, readSchemaState } from './migration-runner'

export interface PreMigrationBackupOptions {
  backupDir: string
  appVersion: string
  now?: () => Date
  log?: Logger
}

const REASONS: Partial<Record<BackupFailureReason, string>> = {
  DISK_FULL: 'Diskte yer yok. Yer açıp uygulamayı yeniden açın.',
  NO_ACCESS:
    'Veri klasöründeki Yedekler klasörüne yazılamıyor. Klasör izinlerini kontrol edip uygulamayı yeniden açın.'
}

const FALLBACK_REASON = 'Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'

/** Güncellemeden önceki yedek alınamadı; migration çalıştırılmaz (CLAUDE.md kural 5). */
export class PreMigrationBackupError extends Error {
  readonly code = 'PRE_MIGRATION_BACKUP_FAILED'
  /** Açılış penceresinde gösterilir: neden ve yapılacak. */
  readonly userMessage: string

  constructor(cause: unknown) {
    super('Migration öncesi yedek alınamadı', { cause })
    this.name = 'PreMigrationBackupError'
    const reason = cause instanceof BackupFailedError ? cause.reason : BackupFailureReason.UNKNOWN
    this.userMessage =
      'Güncelleme yapılmadı: güncellemeden önceki yedek alınamadı. Verileriniz değiştirilmedi.\n\n' +
      (REASONS[reason] ?? FALLBACK_REASON)
  }
}

/**
 * Yedek kaydı, yedek listesinden geri yüklenebilsin ve sağlama toplamı saklansın diye migration'lardan
 * önce yazılır (türü MANUAL: saklama kuralı silmez). Kayıt yazılamazsa dosya yine yerindedir.
 */
function recordBackup(
  db: Database.Database,
  options: PreMigrationBackupOptions,
  snap: ReturnType<typeof createBackupSnapshotSync>
): void {
  try {
    const hasLog = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'BackupLog'")
      .get()
    if (!hasLog) return
    // Repository kullanılmaz: eski şemada sonradan eklenen sütunlar henüz yoktur.
    db.prepare(
      `INSERT INTO BackupLog (kind, target, status, file_name, size_bytes, sha256, app_version, created_at)
       VALUES ('MANUAL', 'LOCAL', 'OK', ?, ?, ?, ?, ?)`
    ).run(
      snap.fileName,
      snap.sizeBytes,
      snap.sha256,
      options.appVersion,
      snap.createdAt.toISOString()
    )
  } catch (err) {
    ;(options.log ?? noopLogger).warn('Güncelleme öncesi yedek kaydı yazılamadı', { error: err })
  }
}

/**
 * Bekleyen migration varsa ve veritabanı boş değilse `VACUUM INTO` ile yedek alır. Yedek alınamazsa
 * `PreMigrationBackupError` fırlatır. Yedek alındıysa true döner.
 */
export function backupBeforeMigration(
  db: Database.Database,
  migrations: Migration[],
  options: PreMigrationBackupOptions
): boolean {
  const { applied, empty } = readSchemaState(db)
  if (empty || migrations.every((m) => applied.has(m.version))) return false
  let snap: ReturnType<typeof createBackupSnapshotSync>
  try {
    snap = createBackupSnapshotSync(db, { ...options, label: PRE_UPDATE_BACKUP_LABEL })
  } catch (err) {
    throw new PreMigrationBackupError(err)
  }
  recordBackup(db, options, snap)
  return true
}
