import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  type AuditLogFilter,
  type AuditLogRecord,
  auditLogFilterSchema,
  auditLogListRequestSchema
} from '@shared/schemas/audit-log'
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
    const { page, pageSize, ...filter } = auditLogListRequestSchema.parse(request)
    const { items, total } = this.repo.list({ ...filter, page, pageSize })
    return {
      items,
      total,
      page,
      pageSize,
      actions: this.repo.listActions(),
      entityTypes: this.repo.listEntityTypes()
    }
  }

  /** Süzgece uyan tüm kayıtlar (Excel/CSV), en yeni önce. */
  listAll(filter: AuditLogFilter): AuditLogRecord[] {
    this.session.require()
    return this.repo.listAll(auditLogFilterSchema.parse(filter))
  }
}
