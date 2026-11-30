import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { BackupKind, type BackupLogRecord } from '@shared/constants/backup'
import type { SessionStore } from '../auth/session-store'
import type { BackupScheduler } from '../backup/backup-scheduler'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from './audit-recorder'

export const BACKUP_BUSY_MESSAGE =
  'Şu anda başka bir yedek alınıyor. Birkaç saniye sonra tekrar deneyin.'
export const BACKUP_UNAVAILABLE_MESSAGE =
  'Yedekleme başlatılamadı. Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'

/**
 * Kullanıcının "Şimdi yedekle" isteği: oturum denetlenir, değişiklik olmasa da MANUAL yedek alınır,
 * başarılıysa denetim kaydı yazılır. Yedek zamanlayıcının kilidiyle alınır; saatlik veya kapanış
 * yedeği sürüyorsa yenisi başlatılmaz.
 */
export class ManualBackupService {
  private readonly audit: AuditRecorder

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly scheduler: BackupScheduler | null,
    private readonly log: Logger = noopLogger,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
  }

  async createNow(): Promise<BackupLogRecord> {
    const user = this.session.require()
    if (!this.scheduler) throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
    const result = await this.scheduler.run(BackupKind.MANUAL, {
      force: true,
      onCreated: (record) => {
        try {
          this.audit.recordAction({
            action: AUDIT_ACTIONS.BACKUP_MANUAL_CREATE,
            userId: user.userId,
            entityType: 'BackupLog',
            entityId: record.id,
            // Dosya adı yazılmaz: kurtarma kodu maskesine (MHT-XXXX…) takılır; kayda entityId ile bağlıdır.
            details: { tür: record.kind, boyut: record.sizeBytes }
          })
        } catch (err) {
          // Yedek alındı; denetim kaydı yazılamadıysa yedeği başarısız saymayız.
          this.log.error('Elle yedek denetim kaydı yazılamadı', { error: err })
        }
      }
    })
    if (result.status !== 'created') throw AppError.businessRule(BACKUP_BUSY_MESSAGE)
    return result.record
  }
}
