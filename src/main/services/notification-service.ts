import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import {
  notificationIdRequestSchema,
  notificationListFiltersSchema
} from '@shared/schemas/notification'
import { toDateOnly } from '@shared/utils/date'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { NotificationEvaluator } from '../notifications/evaluator'
import type { AnyNotificationRule } from '../notifications/rule'
import { NotificationRepository } from '../repositories/notification-repository'
import { SettingRepository } from '../repositories/setting-repository'

export const NOTIFICATION_NOT_FOUND = 'Bildirim bulunamadı. Liste yenilenmiş olabilir.'

export interface NotificationServiceDeps {
  rules: readonly AnyNotificationRule[]
  now?: () => Date
  bookkeeping?: <T>(fn: () => T) => T
  log?: Logger
}

/**
 * Bildirim merkezi servisi (FR-48). Kurallar ayrı bir zamanlayıcıyla değil, liste veya okunmamış
 * sayısı istendiğinde değerlendirilir: üst çubuk sayıyı düzenli sorduğu için veri değişince bildirimler
 * en geç o aralıkta güncellenir, uygulama açılınca da ilk istekte oluşur. Veri ve gün değişmediyse
 * yeniden hesaplanmaz (`runIfChanged`; 50.000 faturada bir değerlendirme ~0,6 sn). Bildirim yazmaları
 * yedek değişiklik sayacına girmez (`bookkeeping`). Karar desteğidir; resmî muhasebe değildir (BR-14).
 */
export class NotificationService {
  private readonly repo: NotificationRepository
  private readonly evaluator: NotificationEvaluator
  private readonly now: () => Date

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    deps: NotificationServiceDeps
  ) {
    this.repo = new NotificationRepository(db)
    this.now = deps.now ?? (() => new Date())
    const settings = new SettingRepository(db)
    this.evaluator = new NotificationEvaluator(db, {
      rules: deps.rules,
      now: this.now,
      context: () => ({
        today: toDateOnly(this.now().toISOString()),
        setting: (key) => settings.get(key)
      }),
      ...(deps.bookkeeping ? { bookkeeping: deps.bookkeeping } : {}),
      log: deps.log ?? noopLogger
    })
  }

  list(request: IpcRequest<'notification:list'>): IpcResponse<'notification:list'> {
    this.session.require()
    const filters = notificationListFiltersSchema.parse(request ?? {})
    this.evaluator.runIfChanged()
    return { ...this.repo.list(filters), unread: this.repo.unread().unread }
  }

  unreadCount(): IpcResponse<'notification:unread-count'> {
    this.session.require()
    this.evaluator.runIfChanged()
    return this.repo.unread()
  }

  markRead(request: IpcRequest<'notification:mark-read'>): IpcResponse<'notification:mark-read'> {
    this.session.require()
    const { id } = notificationIdRequestSchema.parse(request)
    if (!this.repo.exists(id)) throw AppError.notFound(NOTIFICATION_NOT_FOUND)
    return { marked: this.repo.markRead(id, this.now().toISOString()) }
  }

  markAllRead(): IpcResponse<'notification:mark-all-read'> {
    this.session.require()
    return { marked: this.repo.markAllRead(this.now().toISOString()) }
  }
}
