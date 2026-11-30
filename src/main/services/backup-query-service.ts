import type Database from 'better-sqlite3'
import {
  BACKUP_WARN_DRIVE_HOURS_KEY,
  BACKUP_WARN_LOCAL_HOURS_KEY,
  BackupStatus,
  BackupTarget,
  DEFAULT_WARN_DRIVE_HOURS,
  DEFAULT_WARN_LOCAL_HOURS
} from '@shared/constants/backup'
import type { IpcResponse } from '@shared/ipc/contract'
import type { backupListRequestSchema } from '@shared/schemas/backup'
import type { z } from 'zod'
import type { SessionStore } from '../auth/session-store'
import { parseRetentionSetting } from '../backup/retention'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { SettingRepository } from '../repositories/setting-repository'
import type { GoogleConnectionState } from './google-auth-service'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'

export interface BackupIndicatorSources {
  /** Son başarılı yedekten sonra değişen veri var mı (zamanlayıcı). */
  hasUnsavedChanges?: () => boolean
  /** Google bağlantı durumu; verilmezse "disabled". */
  googleState?: () => Promise<GoogleConnectionState>
}

/** Yedekleme sayfası için okuma: yedek geçmişi listesi ve durum özeti. Oturum denetlenir. */
export class BackupQueryService {
  private readonly repo: BackupLogRepository
  private readonly driveQueue: DriveUploadQueueRepository
  private readonly settings: SettingRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly available: boolean,
    private readonly sources: BackupIndicatorSources = {},
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.driveQueue = new DriveUploadQueueRepository(db)
    this.settings = new SettingRepository(db)
  }

  list(request: z.output<typeof backupListRequestSchema>): IpcResponse<'backup:list'> {
    this.session.require()
    const target = request.target === 'all' ? undefined : request.target
    const { items, total } = this.repo.list(request.page, request.pageSize, target)
    const statuses = this.driveQueue.statusesFor(
      items.filter((r) => r.target === BackupTarget.LOCAL).map((r) => r.id)
    )
    return {
      items: items.map((r) => ({ ...r, driveStatus: statuses.get(r.id) ?? null })),
      total
    }
  }

  /**
   * Üst çubuk göstergesinin ham verisi (S5-A6.2). Uyarı kararı arayüzde saf fonksiyonla verilir;
   * burada yalnızca durum okunur (birkaç basit sorgu, dakikada bir çağrılır).
   */
  async getIndicator(): Promise<IpcResponse<'backup:get-indicator'>> {
    this.session.require()
    const lastLocalOk = this.repo.latest(BackupTarget.LOCAL, BackupStatus.OK)
    const lastLocal = this.repo.latest(BackupTarget.LOCAL)
    const lastDriveOk = this.repo.latest(BackupTarget.DRIVE, BackupStatus.OK)
    const lastDrive = this.repo.latest(BackupTarget.DRIVE)
    const state = this.sources.googleState ? await this.sources.googleState() : 'disabled'
    return {
      local: {
        available: this.available,
        lastOkAt: lastLocalOk?.createdAt ?? null,
        lastFailed: lastLocal?.status === BackupStatus.FAILED,
        unsavedChanges: this.sources.hasUnsavedChanges?.() ?? false
      },
      drive: {
        state,
        lastOkAt: lastDriveOk?.createdAt ?? null,
        lastFailed: lastDrive?.status === BackupStatus.FAILED,
        pending: this.driveQueue.countByStatus().PENDING,
        oldestPendingAt: this.driveQueue.oldestPendingBackupAt()
      },
      thresholds: {
        localHours: parseRetentionSetting(
          this.settings.get(BACKUP_WARN_LOCAL_HOURS_KEY),
          DEFAULT_WARN_LOCAL_HOURS,
          1,
          720
        ),
        driveHours: parseRetentionSetting(
          this.settings.get(BACKUP_WARN_DRIVE_HOURS_KEY),
          DEFAULT_WARN_DRIVE_HOURS,
          1,
          720
        )
      }
    }
  }

  getStatus(): IpcResponse<'backup:get-status'> {
    this.session.require()
    const lastLocalOk = this.repo.latest(BackupTarget.LOCAL, BackupStatus.OK)
    const latest = this.repo.latest(BackupTarget.LOCAL)
    const lastLocalFailure = latest?.status === BackupStatus.FAILED ? latest : null
    return { available: this.available, lastLocalOk, lastLocalFailure }
  }
}
