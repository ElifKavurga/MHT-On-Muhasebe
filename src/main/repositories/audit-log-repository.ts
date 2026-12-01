import type Database from 'better-sqlite3'
import type { AuditLogRecord } from '@shared/schemas/audit-log'

export interface AuditLogListFilter {
  search?: string
  action?: string
  entityType?: string
  /** Türkiye günü "YYYY-AA-GG", uçlar dahil. */
  dateFrom?: string
  dateTo?: string
  page: number
  pageSize: number
}

/**
 * Türkiye gününün başlangıcı (UTC ISO). Kayıt zamanı UTC saklanır; Türkiye 2016'dan beri sabit UTC+3
 * olduğundan gün sınırı +03:00 ile hesaplanır.
 */
export function turkeyDayStartUtc(day: string): string {
  return new Date(`${day}T00:00:00+03:00`).toISOString()
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

interface Row {
  id: number
  user_id: number | null
  username: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: string | null
  created_at: string
}

/** LIKE özel karakterlerini kaçırır (kullanıcı % veya _ yazabilir). */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * `AuditLog` tablosuna YALNIZCA OKUMA erişimi. Kayıtlar bu sınıf üzerinden değiştirilemez
 * veya silinemez; yazma altyapısı ayrı bir adımın konusudur.
 */
export class AuditLogRepository {
  constructor(private readonly db: Database.Database) {}

  list(filter: AuditLogListFilter): { items: AuditLogRecord[]; total: number } {
    const { clause, params } = this.where(filter)
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM AuditLog a ${clause}`).get(params) as { n: number }
    ).n
    return {
      items: this.rows(clause, params, filter.pageSize, (filter.page - 1) * filter.pageSize),
      total
    }
  }

  /** Süzgece uyan tüm kayıtlar (dışa aktarma), en yeni önce. */
  listAll(filter: Omit<AuditLogListFilter, 'page' | 'pageSize'>): AuditLogRecord[] {
    const { clause, params } = this.where({ ...filter, page: 1, pageSize: 1 })
    return this.rows(clause, params, -1, 0)
  }

  private where(filter: AuditLogListFilter): { clause: string; params: Record<string, unknown> } {
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.action) {
      where.push('a.action = @action')
      params.action = filter.action
    }
    if (filter.entityType) {
      where.push('a.entity_type = @entityType')
      params.entityType = filter.entityType
    }
    if (filter.dateFrom) {
      where.push('a.created_at >= @from')
      params.from = turkeyDayStartUtc(filter.dateFrom)
    }
    if (filter.dateTo) {
      where.push('a.created_at < @to')
      params.to = turkeyDayStartUtc(nextDay(filter.dateTo))
    }
    const search = filter.search?.trim()
    if (search) {
      where.push(
        `(a.action LIKE @like ESCAPE '\\' OR a.details LIKE @like ESCAPE '\\'
          OR a.entity_type LIKE @like ESCAPE '\\' OR a.entity_id LIKE @like ESCAPE '\\')`
      )
      params.like = likePattern(search)
    }
    return { clause: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '', params }
  }

  private rows(
    clause: string,
    params: Record<string, unknown>,
    limit: number,
    offset: number
  ): AuditLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT a.id, a.user_id, u.username, a.action, a.entity_type, a.entity_id,
                a.details, a.created_at
         FROM AuditLog a LEFT JOIN User u ON u.id = a.user_id
         ${clause}
         ORDER BY a.created_at DESC, a.id DESC LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit, offset }) as Row[]
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      username: r.username,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: r.details,
      createdAt: r.created_at
    }))
  }

  /** Kayıtlarda geçen farklı eylem türleri, alfabetik. */
  listActions(): string[] {
    const rows = this.db.prepare('SELECT DISTINCT action FROM AuditLog ORDER BY action').all() as {
      action: string
    }[]
    return rows.map((r) => r.action)
  }

  /** Kayıtlarda geçen farklı varlık türleri, alfabetik. */
  listEntityTypes(): string[] {
    const rows = this.db
      .prepare(
        'SELECT DISTINCT entity_type AS t FROM AuditLog WHERE entity_type IS NOT NULL ORDER BY t'
      )
      .all() as { t: string }[]
    return rows.map((r) => r.t)
  }
}
