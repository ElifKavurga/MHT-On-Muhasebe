import type Database from 'better-sqlite3'
import type { AuditLogRecord } from '@shared/schemas/audit-log'

export interface AuditLogListFilter {
  search?: string
  action?: string
  page: number
  pageSize: number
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
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter.action) {
      where.push('a.action = @action')
      params.action = filter.action
    }
    const search = filter.search?.trim()
    if (search) {
      where.push(
        `(a.action LIKE @like ESCAPE '\\' OR a.details LIKE @like ESCAPE '\\'
          OR a.entity_type LIKE @like ESCAPE '\\' OR a.entity_id LIKE @like ESCAPE '\\')`
      )
      params.like = likePattern(search)
    }
    const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM AuditLog a ${clause}`).get(params) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `SELECT a.id, a.user_id, u.username, a.action, a.entity_type, a.entity_id,
                a.details, a.created_at
         FROM AuditLog a LEFT JOIN User u ON u.id = a.user_id
         ${clause}
         ORDER BY a.created_at DESC, a.id DESC LIMIT @limit OFFSET @offset`
      )
      .all({
        ...params,
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize
      }) as Row[]
    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        username: r.username,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        details: r.details,
        createdAt: r.created_at
      })),
      total
    }
  }

  /** Kayıtlarda geçen farklı eylem türleri, alfabetik. */
  listActions(): string[] {
    const rows = this.db.prepare('SELECT DISTINCT action FROM AuditLog ORDER BY action').all() as {
      action: string
    }[]
    return rows.map((r) => r.action)
  }
}
