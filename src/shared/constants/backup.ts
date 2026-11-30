/** Yedeğin neden alındığı. */
export const BackupKind = {
  HOURLY: 'HOURLY',
  SHUTDOWN: 'SHUTDOWN',
  MANUAL: 'MANUAL',
  PRE_RESTORE: 'PRE_RESTORE'
} as const
export type BackupKind = (typeof BackupKind)[keyof typeof BackupKind]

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
  UNKNOWN: 'UNKNOWN'
} as const
export type BackupFailureReason = (typeof BackupFailureReason)[keyof typeof BackupFailureReason]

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
}
