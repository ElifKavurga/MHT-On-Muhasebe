import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AuditLogRepository } from '../repositories/audit-log-repository'

/** Denetim kayıtlarını salt okunur listeler; düzenleme veya silme işlemi yoktur. */
export class AuditLogService {
  private readonly repo: AuditLogRepository

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    repo = new AuditLogRepository(db)
  ) {
    this.repo = repo
  }

  list(request: IpcRequest<'audit-log:list'>): IpcResponse<'audit-log:list'> {
    this.session.require()
    const page = request.page ?? 1
    const pageSize = request.pageSize ?? 50
    const { items, total } = this.repo.list({
      search: request.search,
      action: request.action,
      page,
      pageSize
    })
    return {
      items,
      total,
      page,
      pageSize,
      actions: this.repo.listActions()
    }
  }
}
