import type Database from 'better-sqlite3'
import { BackupStatus, BackupTarget } from '@shared/constants/backup'
import type { IpcResponse } from '@shared/ipc/contract'
import type { backupListRequestSchema } from '@shared/schemas/backup'
import type { z } from 'zod'
import type { SessionStore } from '../auth/session-store'
import { BackupLogRepository } from '../repositories/backup-log-repository'

/** Yedekleme sayfası için okuma: yedek geçmişi listesi ve durum özeti. Oturum denetlenir. */
export class BackupQueryService {
  private readonly repo: BackupLogRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly available: boolean,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
  }

  list(request: z.output<typeof backupListRequestSchema>): IpcResponse<'backup:list'> {
    this.session.require()
    const target = request.target === 'all' ? undefined : request.target
    return this.repo.list(request.page, request.pageSize, target)
  }

  getStatus(): IpcResponse<'backup:get-status'> {
    this.session.require()
    const lastLocalOk = this.repo.latest(BackupTarget.LOCAL, BackupStatus.OK)
    const latest = this.repo.latest(BackupTarget.LOCAL)
    const lastLocalFailure = latest?.status === BackupStatus.FAILED ? latest : null
    return { available: this.available, lastLocalOk, lastLocalFailure }
  }
}
