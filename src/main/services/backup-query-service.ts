import type Database from 'better-sqlite3'
import { BackupStatus, BackupTarget } from '@shared/constants/backup'
import type { IpcResponse } from '@shared/ipc/contract'
import type { backupListRequestSchema } from '@shared/schemas/backup'
import type { z } from 'zod'
import type { SessionStore } from '../auth/session-store'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'

/** Yedekleme sayfası için okuma: yedek geçmişi listesi ve durum özeti. Oturum denetlenir. */
export class BackupQueryService {
  private readonly repo: BackupLogRepository
  private readonly driveQueue: DriveUploadQueueRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly available: boolean,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.driveQueue = new DriveUploadQueueRepository(db)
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

  getStatus(): IpcResponse<'backup:get-status'> {
    this.session.require()
    const lastLocalOk = this.repo.latest(BackupTarget.LOCAL, BackupStatus.OK)
    const latest = this.repo.latest(BackupTarget.LOCAL)
    const lastLocalFailure = latest?.status === BackupStatus.FAILED ? latest : null
    return { available: this.available, lastLocalOk, lastLocalFailure }
  }
}
