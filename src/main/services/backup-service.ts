import type Database from 'better-sqlite3'
import {
  type BackupKind,
  type BackupLogRecord,
  BackupFailureReason,
  BackupStatus,
  BackupTarget
} from '@shared/constants/backup'
import { BackupFailedError, createBackupSnapshot } from '../backup/backup-engine'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'

export interface BackupServiceOptions {
  backupDir: string
  appVersion: string
  now?: () => Date
  log?: Logger
}

/**
 * Yerel yedek alır ve her denemeyi (başarılı veya başarısız) `BackupLog`'a yazar.
 * Oturum denetimi bu sınıfı çağıran IPC katmanındadır; zamanlayıcı ve kapanış oturumsuz çağırır.
 */
export class BackupService {
  private readonly repo: BackupLogRepository
  private readonly now: () => Date
  private readonly log: Logger

  constructor(
    private readonly db: Database.Database,
    private readonly options: BackupServiceOptions,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.now = options.now ?? (() => new Date())
    this.log = options.log ?? noopLogger
  }

  /** Yedek alır; başarılıysa OK kaydını döndürür, başarısızsa FAILED kaydı yazıp hatayı yeniden fırlatır. */
  async createLocalBackup(kind: BackupKind): Promise<BackupLogRecord> {
    try {
      const snap = await createBackupSnapshot(this.db, {
        backupDir: this.options.backupDir,
        appVersion: this.options.appVersion,
        now: this.now,
        log: this.log
      })
      return this.repo.insert({
        kind,
        target: BackupTarget.LOCAL,
        status: BackupStatus.OK,
        fileName: snap.fileName,
        sizeBytes: snap.sizeBytes,
        sha256: snap.sha256,
        errorCode: null,
        appVersion: this.options.appVersion,
        createdAt: snap.createdAt.toISOString()
      })
    } catch (err) {
      this.recordFailure(kind, err)
      throw err
    }
  }

  list(page = 1, pageSize = 50): { items: BackupLogRecord[]; total: number } {
    return this.repo.list(page, pageSize)
  }

  private recordFailure(kind: BackupKind, err: unknown): void {
    const reason = err instanceof BackupFailedError ? err.reason : BackupFailureReason.UNKNOWN
    try {
      this.repo.insert({
        kind,
        target: BackupTarget.LOCAL,
        status: BackupStatus.FAILED,
        fileName: null,
        sizeBytes: null,
        sha256: null,
        errorCode: reason,
        appVersion: this.options.appVersion,
        createdAt: this.now().toISOString()
      })
    } catch (logErr) {
      // Disk doluysa kayıt da yazılamayabilir; asıl hata yine de çağırana iletilir.
      this.log.error('Başarısız yedek kaydı yazılamadı', { error: logErr })
    }
  }
}
