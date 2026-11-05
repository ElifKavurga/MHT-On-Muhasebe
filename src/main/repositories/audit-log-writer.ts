import type Database from 'better-sqlite3'

export interface NewAuditLog {
  userId: number | null
  action: string
  entityType: string | null
  entityId: string | null
  details: string | null
}

/**
 * `AuditLog` tablosuna yalnızca EKLEME. Güncelleme ve silme yoktur; kayıtlar değiştirilemez.
 * Okuma `AuditLogRepository` üzerindedir.
 */
export class AuditLogWriter {
  private readonly insertStmt: Database.Statement<
    [number | null, string, string | null, string | null, string | null, string]
  >

  constructor(db: Database.Database) {
    this.insertStmt = db.prepare(
      `INSERT INTO AuditLog (user_id, action, entity_type, entity_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
  }

  insert(entry: NewAuditLog): void {
    this.insertStmt.run(
      entry.userId,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.details,
      new Date().toISOString()
    )
  }
}
