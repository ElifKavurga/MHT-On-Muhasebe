import type Database from 'better-sqlite3'
import {
  BackupStatus,
  BackupTarget,
  type DriveUploadRecord,
  DriveUploadStatus
} from '@shared/constants/backup'

interface Row {
  id: number
  backup_log_id: number
  status: DriveUploadStatus
  attempts: number
  next_attempt_at: string
  last_error_code: string | null
  drive_file_id: string | null
  created_at: string
  updated_at: string
}

function toRecord(row: Row): DriveUploadRecord {
  return {
    id: row.id,
    backupLogId: row.backup_log_id,
    status: row.status,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
    lastErrorCode: row.last_error_code,
    driveFileId: row.drive_file_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

const COLUMNS =
  'q.id, q.backup_log_id, q.status, q.attempts, q.next_attempt_at, q.last_error_code, ' +
  'q.drive_file_id, q.created_at, q.updated_at'

/** `DriveUploadQueue` tablosuna yalnızca SQL erişimi. */
export class DriveUploadQueueRepository {
  constructor(private readonly db: Database.Database) {}

  /**
   * Yerel yedeği kuyruğa ekler; zaten varsa dokunmaz. Yalnızca başarılı yerel yedek eklenebilir.
   * Eklendiyse true döner.
   */
  enqueue(backupLogId: number, now: string): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO DriveUploadQueue (backup_log_id, next_attempt_at, created_at, updated_at)
         SELECT b.id, @now, @now, @now FROM BackupLog b
         WHERE b.id = @id AND b.target = @local AND b.status = @ok
         ON CONFLICT (backup_log_id) DO NOTHING`
      )
      .run({ id: backupLogId, now, local: BackupTarget.LOCAL, ok: BackupStatus.OK })
    return result.changes > 0
  }

  getById(id: number): DriveUploadRecord | null {
    const row = this.db
      .prepare(`SELECT ${COLUMNS} FROM DriveUploadQueue q WHERE q.id = ?`)
      .get(id) as Row | undefined
    return row ? toRecord(row) : null
  }

  getByBackupLogId(backupLogId: number): DriveUploadRecord | null {
    const row = this.db
      .prepare(`SELECT ${COLUMNS} FROM DriveUploadQueue q WHERE q.backup_log_id = ?`)
      .get(backupLogId) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Zamanı gelmiş bekleyenlerden en yeni yedeğe ait olan (en son yedek her zaman önce gider). */
  nextDue(now: string): DriveUploadRecord | null {
    const row = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM DriveUploadQueue q JOIN BackupLog b ON b.id = q.backup_log_id
         WHERE q.status = @pending AND q.next_attempt_at <= @now
         ORDER BY b.created_at DESC, b.id DESC LIMIT 1`
      )
      .get({ pending: DriveUploadStatus.PENDING, now }) as Row | undefined
    return row ? toRecord(row) : null
  }

  /** Bekleyenler içinde en eski yerel yedeğin zamanı (BackupLog.created_at); yoksa null. */
  oldestPendingBackupAt(): string | null {
    return (
      (this.db
        .prepare(
          `SELECT MIN(b.created_at) FROM DriveUploadQueue q JOIN BackupLog b ON b.id = q.backup_log_id
           WHERE q.status = ?`
        )
        .pluck()
        .get(DriveUploadStatus.PENDING) as string | null) ?? null
    )
  }

  /** Bekleyenler arasında en erken yeniden deneme zamanı; bekleyen yoksa null. */
  earliestPending(): string | null {
    return (
      (this.db
        .prepare('SELECT MIN(next_attempt_at) FROM DriveUploadQueue WHERE status = ?')
        .pluck()
        .get(DriveUploadStatus.PENDING) as string | null) ?? null
    )
  }

  /** Verilen yedek kayıtlarının kuyruk durumu (kuyrukta olmayanlar haritada yer almaz). */
  statusesFor(backupLogIds: readonly number[]): Map<number, DriveUploadStatus> {
    const map = new Map<number, DriveUploadStatus>()
    if (backupLogIds.length === 0) return map
    const rows = this.db
      .prepare(
        `SELECT backup_log_id AS id, status FROM DriveUploadQueue
         WHERE backup_log_id IN (${backupLogIds.map(() => '?').join(',')})`
      )
      .all(...backupLogIds) as { id: number; status: DriveUploadStatus }[]
    for (const row of rows) map.set(row.id, row.status)
    return map
  }

  countByStatus(): Record<DriveUploadStatus, number> {
    const counts: Record<DriveUploadStatus, number> = {
      PENDING: 0,
      UPLOADED: 0,
      FAILED: 0,
      DROPPED: 0
    }
    const rows = this.db
      .prepare('SELECT status, COUNT(*) AS n FROM DriveUploadQueue GROUP BY status')
      .all() as { status: DriveUploadStatus; n: number }[]
    for (const row of rows) counts[row.status] = row.n
    return counts
  }

  markUploaded(id: number, driveFileId: string, now: string): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET status = @status, drive_file_id = @driveFileId,
           attempts = attempts + 1, last_error_code = NULL, updated_at = @now WHERE id = @id`
      )
      .run({ id, driveFileId, now, status: DriveUploadStatus.UPLOADED })
  }

  /** Başarısız denemeyi yazar; `nextAttemptAt` verilirse bekler, verilmezse `status` kalıcıdır. */
  markAttemptFailed(
    id: number,
    update: { status: DriveUploadStatus; errorCode: string; nextAttemptAt?: string; now: string }
  ): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET status = @status, attempts = attempts + 1,
           last_error_code = @errorCode,
           next_attempt_at = COALESCE(@nextAttemptAt, next_attempt_at), updated_at = @now
         WHERE id = @id`
      )
      .run({ id, ...update, nextAttemptAt: update.nextAttemptAt ?? null })
  }

  /** Deneme sayılmadan bekletir (ör. Google bağlantısı yok). */
  postpone(id: number, nextAttemptAt: string, errorCode: string, now: string): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET next_attempt_at = ?, last_error_code = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextAttemptAt, errorCode, now, id)
  }

  /** `until` zamanından önce denenecek bekleyenleri, deneme sayılmadan `until`'e erteler. */
  postponeDueUntil(until: string, now: string): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET next_attempt_at = @until, updated_at = @now
         WHERE status = @pending AND next_attempt_at < @until`
      )
      .run({ until, now, pending: DriveUploadStatus.PENDING })
  }

  markDropped(id: number, errorCode: string, now: string): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET status = ?, last_error_code = ?, updated_at = ? WHERE id = ?`
      )
      .run(DriveUploadStatus.DROPPED, errorCode, now, id)
  }

  /** Bekleyenlerin hepsini şimdi denenecek hale getirir (ör. Google yeniden bağlandı). */
  makeAllPendingDue(now: string): void {
    this.db
      .prepare(
        `UPDATE DriveUploadQueue SET next_attempt_at = @now, updated_at = @now
         WHERE status = @pending AND next_attempt_at > @now`
      )
      .run({ now, pending: DriveUploadStatus.PENDING })
  }

  /** Tüm kayıtlar, eskiden yeniye (geri yüklemede yeni veritabanına aktarılmak için). */
  listAll(): DriveUploadRecord[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM DriveUploadQueue q ORDER BY q.id`)
      .all() as Row[]
    return rows.map(toRecord)
  }

  insertWithId(record: DriveUploadRecord): void {
    this.db
      .prepare(
        `INSERT INTO DriveUploadQueue (id, backup_log_id, status, attempts, next_attempt_at,
           last_error_code, drive_file_id, created_at, updated_at)
         VALUES (@id, @backupLogId, @status, @attempts, @nextAttemptAt, @lastErrorCode,
           @driveFileId, @createdAt, @updatedAt)`
      )
      .run(record)
  }

  deleteAll(): void {
    this.db.prepare('DELETE FROM DriveUploadQueue').run()
  }
}
