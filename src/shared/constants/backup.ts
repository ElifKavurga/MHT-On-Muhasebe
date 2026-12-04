/** Yedeğin neden alındığı. */
export const BackupKind = {
  HOURLY: 'HOURLY',
  SHUTDOWN: 'SHUTDOWN',
  MANUAL: 'MANUAL',
  PRE_RESTORE: 'PRE_RESTORE'
} as const
export type BackupKind = (typeof BackupKind)[keyof typeof BackupKind]

/**
 * Migration'lardan önce alınan yedeğin dosya adındaki etiketi. Kayıtta türü MANUAL'dır (saklama
 * kuralı silmez); listede bu etiketle "Güncelleme öncesi" olarak gösterilir.
 */
export const PRE_UPDATE_BACKUP_LABEL = 'guncelleme-oncesi'

/** Yedeğin yazıldığı yer. */
export const BackupTarget = {
  LOCAL: 'LOCAL',
  FOLDER: 'FOLDER',
  DRIVE: 'DRIVE'
} as const
export type BackupTarget = (typeof BackupTarget)[keyof typeof BackupTarget]

export const BackupStatus = {
  OK: 'OK',
  FAILED: 'FAILED'
} as const
export type BackupStatus = (typeof BackupStatus)[keyof typeof BackupStatus]

/** Başarısız yedeğin genel nedeni; günlüğe ve BackupLog'a yalnızca bu yazılır. */
export const BackupFailureReason = {
  DISK_FULL: 'DISK_FULL',
  NO_ACCESS: 'NO_ACCESS',
  /** Hedef klasör/USB bulunamadı veya çıkarıldı. */
  TARGET_MISSING: 'TARGET_MISSING',
  /** Kopyanın sağlama toplamı kaynakla tutmadı. */
  CHECKSUM_MISMATCH: 'CHECKSUM_MISMATCH',
  /** Kaynak yedek dosyası bulunamadı (silinmiş veya taşınmış). */
  SOURCE_MISSING: 'SOURCE_MISSING',
  UNKNOWN: 'UNKNOWN'
} as const
export type BackupFailureReason = (typeof BackupFailureReason)[keyof typeof BackupFailureReason]

/** Saklama ayarları (Setting tablosu). Geçersiz veya boş değerde varsayılan kullanılır. */
export const BACKUP_RETENTION_DAYS_KEY = 'backup.retention_days'
export const BACKUP_RETENTION_WEEKS_KEY = 'backup.retention_weeks'

/**
 * Üst çubuktaki yedek uyarısının eşikleri (saat). Yedeklenmemiş veri bu süreden uzun kalırsa
 * uyarılır. Ayarlar tablosunda; düzenleme ekranı yedek ayarlarıyla (FR-72) gelecek.
 */
export const BACKUP_WARN_LOCAL_HOURS_KEY = 'backup.warn_local_hours'
export const BACKUP_WARN_DRIVE_HOURS_KEY = 'backup.warn_drive_hours'
export const DEFAULT_WARN_LOCAL_HOURS = 24
export const DEFAULT_WARN_DRIVE_HOURS = 48

export interface BackupLogRecord {
  id: number
  kind: BackupKind
  target: BackupTarget
  status: BackupStatus
  fileName: string | null
  sizeBytes: number | null
  sha256: string | null
  errorCode: string | null
  appVersion: string
  createdAt: string
  /** Saklama politikasıyla dosyası silindiyse zamanı; yoksa null. */
  prunedAt: string | null
}

/** Drive yükleme kuyruğundaki bir yedeğin durumu (DriveUploadQueue, migration 014). */
export const DriveUploadStatus = {
  /** Gönderilmeyi bekliyor (ilk deneme veya yeniden deneme zamanı gelmedi). */
  PENDING: 'PENDING',
  UPLOADED: 'UPLOADED',
  /** Yeniden denemeyle düzelmeyen hata; BackupLog'a DRIVE/FAILED satırı yazılır. */
  FAILED: 'FAILED',
  /** Yerel dosya saklama kuralıyla silindiği için gönderilmeden kuyruktan çıkarıldı. */
  DROPPED: 'DROPPED'
} as const
export type DriveUploadStatus = (typeof DriveUploadStatus)[keyof typeof DriveUploadStatus]

/** Yedekleme sayfasındaki liste satırı: yerel yedeğin Drive kuyruğundaki durumu da gelir. */
export type BackupListItem = BackupLogRecord & {
  /** Yalnızca yerel yedeklerde; kuyruğa hiç girmediyse (Google bağlı değildi) null. */
  driveStatus: DriveUploadStatus | null
}

export interface DriveUploadRecord {
  id: number
  backupLogId: number
  status: DriveUploadStatus
  attempts: number
  nextAttemptAt: string
  lastErrorCode: string | null
  driveFileId: string | null
  createdAt: string
  updatedAt: string
}
