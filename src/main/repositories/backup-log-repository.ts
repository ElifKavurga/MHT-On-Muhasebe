import type Database from 'better-sqlite3'
import type {
  BackupKind,
  BackupLogRecord,
  BackupStatus,
  BackupTarget
} from '@shared/constants/backup'

export interface BackupLogInsert {
  kind: BackupKind
  target: BackupTarget
  status: BackupStatus
  fileName: string | null
  sizeBytes: number | null
  sha256: string | null
  errorCode: string | null
  appVersion: string
  createdAt: string
}

interface Row {
  id: number
  kind: BackupKind
  target: BackupTarget
  status: BackupStatus
  file_name: string | null
  size_bytes: number | null
  sha256: string | null
  error_code: string | null
  app_version: string
  created_at: string
}

function toRecord(row: Row): BackupLogRecord {
  return {
    id: row.id,
    kind: row.kind,
    target: row.target,
    status: row.status,
    fileName: row.file_name,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    errorCode: row.error_code,
    appVersion: row.app_version,
    createdAt: row.created_at
  }
}

const COLUMNS =
  'id, kind, target, status, file_name, size_bytes, sha256, error_code, app_version, created_at'

/** `BackupLog` tablosuna yalnızca SQL erişimi. Kayıtlar eklenir, silinmez. */
export class BackupLogRepository {
  private readonly insertStmt: Database.Statement<[BackupLogInsert]>
  private readonly selectByIdStmt: Database.Statement<[number], Row>

  constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare(
      `INSERT INTO BackupLog
         (kind, target, status, file_name, size_bytes, sha256, error_code, app_version, created_at)
       VALUES (@kind, @target, @status, @fileName, @sizeBytes, @sha256, @errorCode, @appVersion,
               @createdAt)`
    )
    this.selectByIdStmt = db.prepare(`SELECT ${COLUMNS} FROM BackupLog WHERE id = ?`)
  }

  insert(entry: BackupLogInsert): BackupLogRecord {
    const id = Number(this.insertStmt.run(entry).lastInsertRowid)
    return this.getById(id) as BackupLogRecord
  }

  getById(id: number): BackupLogRecord | null {
    const row = this.selectByIdStmt.get(id)
    return row ? toRecord(row) : null
  }

  /** En yeni kayıt önce. */
  list(page: number, pageSize: number): { items: BackupLogRecord[]; total: number } {
    const total = (this.db.prepare('SELECT COUNT(*) AS n FROM BackupLog').get() as { n: number }).n
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM BackupLog ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
      )
      .all(pageSize, (page - 1) * pageSize) as Row[]
    return { items: rows.map(toRecord), total }
  }
}
