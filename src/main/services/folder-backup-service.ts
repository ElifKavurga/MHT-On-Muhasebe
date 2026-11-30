import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { BackupFailureReason } from '@shared/constants/backup'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { assertTargetFolder, copyBackupToFolder } from '../backup/backup-copy'
import { BackupFailedError } from '../backup/backup-engine'
import type { BackupScheduler } from '../backup/backup-scheduler'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from './audit-recorder'
import type { BackupService } from './backup-service'
import { BACKUP_UNAVAILABLE_MESSAGE, type ManualBackupService } from './manual-backup-service'

/** Kullanıcıya klasör seçtirir; vazgeçerse null. Electron penceresi main süreçte açılır. */
export type ChooseFolder = () => Promise<string | null>

export interface FolderBackupDeps {
  backups: BackupService
  scheduler: BackupScheduler
  manual: ManualBackupService
  chooseFolder: ChooseFolder
}

/**
 * Yedeği kullanıcının seçtiği klasöre/USB'ye kaydeder. `backupId` verilirse o yerel yedek,
 * verilmezse yeni alınan elle yedek kopyalanır. Kopyanın sağlama toplamı doğrulanır; sonuç
 * BackupLog'a FOLDER satırı olarak yazılır (klasör yolu yazılmaz).
 */
export class FolderBackupService {
  private readonly audit: AuditRecorder

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly deps: FolderBackupDeps | null,
    private readonly log: Logger = noopLogger,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
  }

  async saveToFolder(
    request: IpcRequest<'backup:save-to-folder'>
  ): Promise<IpcResponse<'backup:save-to-folder'>> {
    const user = this.session.require()
    const deps = this.deps
    if (!deps) throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
    // Seçilen yedek baştan doğrulanır; klasör penceresi boşuna açılmasın.
    if (request.backupId !== undefined) deps.backups.resolveLocalBackup(request.backupId)

    const folder = await deps.chooseFolder()
    if (!folder) return { status: 'cancelled' }

    // Klasöre ulaşılamıyorsa (USB çıkarılmış) boşuna yeni yedek alınmaz.
    if (request.backupId === undefined) await assertTargetFolder(folder)
    const backupId = request.backupId ?? (await deps.manual.createNow()).id
    const { record, path } = deps.backups.resolveLocalBackup(backupId)
    if (!record.sha256)
      throw AppError.notFound('Yedeğin sağlama toplamı yok. Başka bir yedek seçin.')

    try {
      const copied = await copyBackupToFolder(path, folder, record.sha256)
      deps.scheduler.excludeFromChanges(() => {
        const row = deps.backups.recordFolderCopy(record, { ok: true, ...copied })
        this.audit.recordAction({
          action: AUDIT_ACTIONS.BACKUP_FOLDER_SAVE,
          userId: user.userId,
          entityType: 'BackupLog',
          entityId: row.id,
          details: { tür: record.kind, boyut: copied.sizeBytes }
        })
      })
      return { status: 'saved', folder, fileName: copied.fileName, sizeBytes: copied.sizeBytes }
    } catch (err) {
      const reason = err instanceof BackupFailedError ? err.reason : BackupFailureReason.UNKNOWN
      try {
        deps.scheduler.excludeFromChanges(() =>
          deps.backups.recordFolderCopy(record, { ok: false, reason })
        )
      } catch (logErr) {
        this.log.error('Klasöre kopya hatası kaydedilemedi', { error: logErr })
      }
      this.log.error('Yedek klasöre kaydedilemedi', { code: reason, error: err })
      throw err instanceof AppError
        ? err
        : AppError.businessRule('Yedek klasöre kaydedilemedi. Tekrar deneyin.')
    }
  }
}
