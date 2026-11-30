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
  pruned_at: string | null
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
    createdAt: row.created_at,
    prunedAt: row.pruned_at
  }
}

const COLUMNS =
  'id, kind, target, status, file_name, size_bytes, sha256, error_code, app_version, created_at, pruned_at'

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

  /** En yeni kayıt önce; `target` verilirse yalnızca o hedef. */
  list(
    page: number,
    pageSize: number,
    target?: BackupTarget
  ): { items: BackupLogRecord[]; total: number } {
    const where = target ? 'WHERE target = @target' : ''
    const params = { target: target ?? null, limit: pageSize, offset: (page - 1) * pageSize }
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM BackupLog ${where}`).get(params) as { n: number }
    ).n
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM BackupLog ${where}
         ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset`
      )
      .all(params) as Row[]
    return { items: rows.map(toRecord), total }
  }

  /** Hedefteki en yeni kayıt; `status` verilirse yalnızca o durumdaki. */
  latest(target: BackupTarget, status?: BackupStatus): BackupLogRecord | null {
    const row = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM BackupLog
         WHERE target = @target AND (@status IS NULL OR status = @status)
         ORDER BY created_at DESC, id DESC LIMIT 1`
      )
      .get({ target, status: status ?? null }) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Tüm kayıtlar, eskiden yeniye (geri yüklemede yeni veritabanına aktarılmak için). */
  listAll(): BackupLogRecord[] {
    const rows = this.db.prepare(`SELECT ${COLUMNS} FROM BackupLog ORDER BY id`).all() as Row[]
    return rows.map(toRecord)
  }

  /** Kaydı kimliğiyle birlikte ekler (geri yüklemeden sonra aktarım). */
  insertWithId(record: BackupLogRecord): void {
    this.db
      .prepare(
        `INSERT INTO BackupLog (id, kind, target, status, file_name, size_bytes, sha256, error_code,
           app_version, created_at, pruned_at)
         VALUES (@id, @kind, @target, @status, @fileName, @sizeBytes, @sha256, @errorCode,
           @appVersion, @createdAt, @prunedAt)`
      )
      .run(record)
  }

  deleteAll(): void {
    this.db.prepare('DELETE FROM BackupLog').run()
  }

  /** Bu sağlama toplamına sahip en yeni başarılı kayıt (yerel yedek veya klasör kopyası). */
  findOkBySha256(sha256: string): BackupLogRecord | null {
    const row = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM BackupLog WHERE sha256 = ? AND status = 'OK'
         ORDER BY created_at DESC, id DESC LIMIT 1`
      )
      .get(sha256) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Dosyası hâlâ duran (silinmemiş) başarılı yedekler; saklama kuralı bunlara uygulanır. */
  listRetained(target: BackupTarget): BackupLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM BackupLog
         WHERE target = ? AND status = 'OK' AND pruned_at IS NULL
         ORDER BY created_at DESC, id DESC`
      )
      .all(target) as Row[]
    return rows.map(toRecord)
  }

  /** Drive'dan temizlenen dosyanın DRIVE/OK satırlarını işaretler (dosya adı ve sağlama toplamıyla). */
  markDrivePruned(fileName: string, sha256: string, prunedAt: string): void {
    this.db
      .prepare(
        `UPDATE BackupLog SET pruned_at = ?
         WHERE target = 'DRIVE' AND status = 'OK' AND file_name = ? AND sha256 = ?
           AND pruned_at IS NULL`
      )
      .run(prunedAt, fileName, sha256)
  }

  markPruned(id: number, prunedAt: string): void {
    this.db
      .prepare('UPDATE BackupLog SET pruned_at = ? WHERE id = ? AND pruned_at IS NULL')
      .run(prunedAt, id)
  }
}
