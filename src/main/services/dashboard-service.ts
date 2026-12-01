import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { RECENT_ACTIVITY_LIMIT } from '@shared/schemas/dashboard'
import { toDateOnly } from '@shared/utils/date'
import { monthRange, previousMonthToDate, previousPeriod } from '@shared/utils/period'
import type { SessionStore } from '../auth/session-store'
import { DashboardRepository } from '../repositories/dashboard-repository'

/** Ana sayfa özetleri. Karar desteğidir; resmî muhasebe değildir. */
export class DashboardService {
  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly repo = new DashboardRepository(db),
    private readonly now: () => Date = () => new Date()
  ) {}

  /**
   * Dönem verilmezse bugünün (Türkiye saati) içinde bulunduğu takvim ayı kullanılır ve geçen ayın
   * aynı günleriyle karşılaştırılır (ay başında eksik ay, tam geçen ayla kıyaslanmasın). Dönem
   * verilirse hemen önceki eşdeğer dönemle karşılaştırılır.
   */
  getSummaryStats(
    request?: IpcRequest<'dashboard:get-summary'>
  ): IpcResponse<'dashboard:get-summary'> {
    this.session.require()
    if (request) return this.repo.summary(request, previousPeriod(request))
    const today = toDateOnly(this.now().toISOString())
    return this.repo.summary(monthRange(today), previousMonthToDate(today))
  }

  getRecentActivities(): IpcResponse<'dashboard:get-recent-activities'> {
    this.session.require()
    return { items: this.repo.recentActivities(RECENT_ACTIVITY_LIMIT) }
  }
}
