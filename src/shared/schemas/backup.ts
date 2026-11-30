import { z } from 'zod'
import { BackupKind, BackupStatus, BackupTarget, DriveUploadStatus } from '../constants/backup'
import { GOOGLE_CONNECTION_STATES } from './google'

/** BackupLog kaydı (arayüze giden biçim). Dosyanın tam yolu ve kişisel veri içermez. */
export const backupLogRecordSchema = z.object({
  id: z.number().int().positive(),
  kind: z.enum(Object.values(BackupKind)),
  target: z.enum(Object.values(BackupTarget)),
  status: z.enum(Object.values(BackupStatus)),
  fileName: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative().nullable(),
  sha256: z.string().nullable(),
  errorCode: z.string().nullable(),
  appVersion: z.string(),
  createdAt: z.string(),
  prunedAt: z.string().nullable()
})

/** Liste satırı: kayıt + yerel yedeğin Drive kuyruğundaki durumu. */
export const backupListItemSchema = backupLogRecordSchema.extend({
  driveStatus: z.enum(Object.values(DriveUploadStatus)).nullable()
})

export const BACKUP_PAGE_SIZE_OPTIONS = [25, 50, 100] as const

export const backupListRequestSchema = z
  .object({
    target: z.enum([...Object.values(BackupTarget), 'all']).default('all'),
    page: z.number().int().min(1).default(1),
    pageSize: z.union(BACKUP_PAGE_SIZE_OPTIONS.map((n) => z.literal(n))).default(50)
  })
  .strict()

export const backupListResponseSchema = z.object({
  items: z.array(backupListItemSchema),
  total: z.number().int().nonnegative()
})

/** Yedekleme sayfasının üstündeki durum özeti. */
export const backupStatusSchema = z.object({
  /** Yedek zamanlayıcısı çalışıyor mu (açılışta kurulamadıysa false). */
  available: z.boolean(),
  /** En son başarılı yerel yedek. */
  lastLocalOk: backupLogRecordSchema.nullable(),
  /** En son yerel yedek denemesi başarısızsa o kayıt (sonrasında başarılı yedek yoksa). */
  lastLocalFailure: backupLogRecordSchema.nullable()
})

/** Üst çubuktaki yedek göstergesinin ham verisi; uyarı kararı arayüzdeki saf fonksiyonda. */
export const backupIndicatorSchema = z.object({
  local: z.object({
    /** Yedek zamanlayıcısı çalışıyor mu. */
    available: z.boolean(),
    lastOkAt: z.string().nullable(),
    /** En son yerel yedek denemesi başarısız mı (sonrasında başarılı yedek yok). */
    lastFailed: z.boolean(),
    /** Son başarılı yedekten sonra değişen (yedeklenmemiş) veri var mı. */
    unsavedChanges: z.boolean()
  }),
  drive: z.object({
    state: z.enum(GOOGLE_CONNECTION_STATES),
    lastOkAt: z.string().nullable(),
    /** En son Drive yükleme denemesi kalıcı hatayla mı bitti. */
    lastFailed: z.boolean(),
    /** Gönderilmeyi bekleyen yedek sayısı. */
    pending: z.number().int().nonnegative(),
    /** Bekleyenlerden en eskisinin yerel yedek zamanı (Drive'ın ne kadar geride kaldığı). */
    oldestPendingAt: z.string().nullable()
  }),
  thresholds: z.object({
    localHours: z.number().int().positive(),
    driveHours: z.number().int().positive()
  })
})

/** Geri yükleme için diskten seçilen dosyanın main süreçteki kimliği (yol arayüze gitmez). */
export const restoreFileTokenSchema = z.string().regex(/^[0-9a-f]{32}$/)

/** Geri yükleme için seçilen (veya Drive'dan indirilen) dosya; yol arayüze gitmez. */
export const restorePickedFileSchema = z.object({
  status: z.literal('picked'),
  token: restoreFileTokenSchema,
  fileName: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  /** Dosyanın son değiştirilme zamanı (Drive'dan indirilende yedeğin alındığı an; UTC ISO). */
  modifiedAt: z.string(),
  /**
   * Sağlama toplamı doğrulanabildi mi: bu bilgisayarın yedek geçmişinde kayıtlı ya da Drive'daki
   * değerle tutuyor.
   */
  checksumKnown: z.boolean()
})

export const backupPickRestoreFileResponseSchema = z.discriminatedUnion('status', [
  restorePickedFileSchema,
  z.object({ status: z.literal('cancelled') })
])

/** Kurulum sihirbazında Drive'daki yedek (uygulamanın yüklediği). */
export const driveBackupItemSchema = z.object({
  fileId: z.string(),
  fileName: z.string(),
  sizeBytes: z.number().int().nonnegative().nullable(),
  kind: z.enum(Object.values(BackupKind)),
  /** Yedeğin alındığı an (dosya adındaki yerel saatten; UTC ISO). */
  createdAt: z.string()
})

export const setupDriveBackupListResponseSchema = z.object({
  /** "MHT Yedekleri" klasörü bulundu mu (yoksa liste boştur). */
  folderFound: z.boolean(),
  items: z.array(driveBackupItemSchema)
})

/** Drive dosya kimliği: harf, rakam, tire ve alt çizgi. */
export const setupDownloadDriveBackupRequestSchema = z
  .object({ fileId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) })
  .strict()

export const setupRestoreRequestSchema = z.object({ token: restoreFileTokenSchema }).strict()

/** Geri yüklenecek kaynak: listedeki yerel yedek veya diskten seçilen dosya. */
export const backupRestoreRequestSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('backup'), backupId: z.number().int().positive() }).strict(),
  z.object({ source: z.literal('file'), token: restoreFileTokenSchema }).strict()
])

/** Geri yükleme başarılıysa uygulama yeniden başlar; arayüz bu yanıtı nadiren görür. */
export const backupRestoreResponseSchema = z.object({ status: z.literal('restarting') })

/** `backupId` verilmezse yeni elle yedek alınıp kaydedilir. */
export const backupSaveToFolderRequestSchema = z
  .object({ backupId: z.number().int().positive().optional() })
  .strict()

export const backupSaveToFolderResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('saved'),
    /** Kullanıcının seçtiği klasör; yalnızca arayüzde gösterilir, günlüğe ve BackupLog'a yazılmaz. */
    folder: z.string(),
    fileName: z.string(),
    sizeBytes: z.number().int().nonnegative()
  }),
  z.object({ status: z.literal('cancelled') })
])
