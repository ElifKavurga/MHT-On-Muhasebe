import type Database from 'better-sqlite3'
import type { IpcResponse } from '@shared/ipc/contract'
import { RECENT_ACTIVITY_LIMIT } from '@shared/schemas/dashboard'
import type { SessionStore } from '../auth/session-store'
import { DashboardRepository } from '../repositories/dashboard-repository'

/** Ana sayfa özetleri. Karar desteğidir; resmî muhasebe değildir. */
export class DashboardService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new DashboardRepository(db)
  ) {}

  getSummaryStats(): IpcResponse<'dashboard:get-summary'> {
    this.session.require()
    return this.repo.summary()
  }

  getRecentActivities(): IpcResponse<'dashboard:get-recent-activities'> {
    this.session.require()
    return { items: this.repo.recentActivities(RECENT_ACTIVITY_LIMIT) }
  }
}
