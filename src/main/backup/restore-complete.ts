import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { PRE_UPDATE_BACKUP_LABEL } from '@shared/constants/backup'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import { AuditRecorder } from '../services/audit-recorder'
import { readRestoreMarker, removeRestoreMarker } from './restore-swap'

export type PendingRestoreResult = 'none' | 'completed' | 'invalid'

/**
 * Geri yüklemeden sonraki ilk açılışta (migration'lar uygulandıktan, zamanlayıcı başlamadan önce)
 * çağrılır. İşaret dosyası varsa tek transaction'da:
 * - bu bilgisayardaki yedek dosyalarının güncel kaydı (BackupLog) ve Drive yükleme kuyruğu yeni
 *   veritabanına aktarılır;
 *   geri yüklenen yedekteki eski kayıtlar artık var olmayan dosyaları gösterebileceği için silinir,
 * - denetim kaydına "yedekten geri yüklendi" yazılır.
 * Sonra işaret dosyası silinir. Bozuk işaret dosyası günlüğe yazılıp silinir; açılış engellenmez.
 */
export function completePendingRestore(
  db: Database.Database,
  dbPath: string,
  log: Logger = noopLogger
): PendingRestoreResult {
  const marker = readRestoreMarker(dbPath)
  if (marker === null) return 'none'
  if (marker === 'invalid') {
    log.warn('Geri yükleme işaret dosyası okunamadı; yok sayıldı')
    removeRestoreMarker(dbPath)
    return 'invalid'
  }

  const repo = new BackupLogRepository(db)
  const driveQueue = new DriveUploadQueueRepository(db)
  const audit = new AuditRecorder(db)
  const userExists =
    marker.userId !== null &&
    db.prepare('SELECT 1 FROM User WHERE id = ?').get(marker.userId) !== undefined
  db.transaction(() => {
    if (!marker.keepExistingRecords) {
      // Bu açılışta migration'lardan önce alınan yedeğin dosyası durur; kaydı da korunur.
      const preUpdate = repo
        .listAll()
        .filter(
          (r) => r.createdAt >= marker.restoredAt && r.fileName?.includes(PRE_UPDATE_BACKUP_LABEL)
        )
      driveQueue.deleteAll()
      repo.deleteAll()
      for (const record of marker.backupLog) repo.insertWithId(record)
      for (const item of marker.driveQueue ?? []) driveQueue.insertWithId(item)
      for (const record of preUpdate) repo.insert(record)
    }
    audit.recordAction({
      action: AUDIT_ACTIONS.BACKUP_RESTORE,
      userId: userExists ? marker.userId : null,
      entityType: 'Backup',
      details: {
        tür: marker.source.kind ?? 'Dosyadan',
        sağlama: marker.source.sha256.slice(0, 12),
        kayıtlı: marker.source.checksumKnown
      }
    })
  })()
  removeRestoreMarker(dbPath)
  log.info('Yedekten geri yükleme tamamlandı')
  return 'completed'
}
