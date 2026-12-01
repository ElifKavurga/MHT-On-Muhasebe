import type Database from 'better-sqlite3'
import type {
  NotificationEntityType,
  NotificationListRequest,
  NotificationRecord,
  NotificationSeverity
} from '@shared/schemas/notification'

interface Row {
  id: number
  rule_code: string
  severity: NotificationSeverity
  entity_type: NotificationEntityType | null
  entity_id: number | null
  dedupe_key: string
  title: string
  reason: string
  created_at: string
  updated_at: string
  read_at: string | null
  resolved_at: string | null
}

export interface OpenNotification {
  id: number
  dedupeKey: string
  severity: NotificationSeverity
  title: string
  reason: string
}

export interface NotificationWrite {
  ruleCode: string
  severity: NotificationSeverity
  entityType: NotificationEntityType | null
  entityId: number | null
  dedupeKey: string
  title: string
  reason: string
}

const toRecord = (r: Row): NotificationRecord => ({
  id: r.id,
  ruleCode: r.rule_code,
  severity: r.severity,
  entityType: r.entity_type,
  entityId: r.entity_id,
  title: r.title,
  reason: r.reason,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  readAt: r.read_at,
  resolvedAt: r.resolved_at
})

const SEVERITY_ORDER = `CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END`

/** `Notification` tablosuna SQL erişimi. Satır silinmez; kapatma `resolved_at` ile yapılır. */
export class NotificationRepository {
  constructor(private readonly db: Database.Database) {}

  openByRule(ruleCode: string): OpenNotification[] {
    return this.db
      .prepare(
        `SELECT id, dedupe_key AS dedupeKey, severity, title, reason
           FROM Notification WHERE rule_code = ? AND resolved_at IS NULL`
      )
      .all(ruleCode) as OpenNotification[]
  }

  insert(n: NotificationWrite, now: string): void {
    this.db
      .prepare(
        `INSERT INTO Notification
           (rule_code, severity, entity_type, entity_id, dedupe_key, title, reason, created_at, updated_at)
         VALUES (@ruleCode, @severity, @entityType, @entityId, @dedupeKey, @title, @reason, @now, @now)`
      )
      .run({ ...n, now })
  }

  /**
   * Açık bildirimin metnini/önemini günceller. Önem yükselirse okundu durumu sıfırlanır (kullanıcı
   * yeniden görsün); yalnızca metin değişirse (ör. gecikme günü arttı) okundu korunur.
   */
  update(
    id: number,
    n: Pick<NotificationWrite, 'severity' | 'title' | 'reason'>,
    escalated: boolean,
    now: string
  ): void {
    this.db
      .prepare(
        `UPDATE Notification SET severity = @severity, title = @title, reason = @reason, updated_at = @now
           ${escalated ? ', read_at = NULL' : ''}
         WHERE id = @id`
      )
      .run({ ...n, id, now })
  }

  resolve(id: number, now: string): void {
    this.db.prepare('UPDATE Notification SET resolved_at = ? WHERE id = ?').run(now, id)
  }

  list({ filter, severity, page, pageSize }: NotificationListRequest): {
    items: NotificationRecord[]
    total: number
  } {
    const where = [
      filter === 'unread' ? 'resolved_at IS NULL AND read_at IS NULL' : '',
      filter === 'open' ? 'resolved_at IS NULL' : '',
      severity ? 'severity = @severity' : ''
    ].filter(Boolean)
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const params = { severity: severity ?? null, limit: pageSize, offset: (page - 1) * pageSize }
    const rows = this.db
      .prepare(
        `SELECT * FROM Notification ${clause}
          ORDER BY resolved_at IS NOT NULL, read_at IS NOT NULL, ${SEVERITY_ORDER}, updated_at DESC, id DESC
          LIMIT @limit OFFSET @offset`
      )
      .all(params) as Row[]
    const { total } = this.db
      .prepare(`SELECT COUNT(*) AS total FROM Notification ${clause}`)
      .get(params) as { total: number }
    return { items: rows.map(toRecord), total }
  }

  unread(): { unread: number; highest: NotificationSeverity | null } {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n, MIN(${SEVERITY_ORDER}) AS rank
           FROM Notification WHERE resolved_at IS NULL AND read_at IS NULL`
      )
      .get() as { n: number; rank: number | null }
    const highest: NotificationSeverity | null =
      row.rank === null ? null : ((['CRITICAL', 'WARNING', 'INFO'] as const)[row.rank] ?? null)
    return { unread: row.n, highest }
  }

  markRead(id: number, now: string): number {
    return this.db
      .prepare('UPDATE Notification SET read_at = ? WHERE id = ? AND read_at IS NULL')
      .run(now, id).changes
  }

  markAllRead(now: string): number {
    return this.db
      .prepare('UPDATE Notification SET read_at = ? WHERE read_at IS NULL AND resolved_at IS NULL')
      .run(now).changes
  }

  exists(id: number): boolean {
    return this.db.prepare('SELECT 1 FROM Notification WHERE id = ?').get(id) !== undefined
  }
}
