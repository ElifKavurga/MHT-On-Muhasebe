import { z } from 'zod'
import { BackupKind, BackupStatus, BackupTarget, DriveUploadStatus } from '../constants/backup'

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

/** Geri yükleme için diskten seçilen dosyanın main süreçteki kimliği (yol arayüze gitmez). */
export const restoreFileTokenSchema = z.string().regex(/^[0-9a-f]{32}$/)

export const backupPickRestoreFileResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('picked'),
    token: restoreFileTokenSchema,
    fileName: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    /** Dosyanın son değiştirilme zamanı (UTC ISO). */
    modifiedAt: z.string(),
    /** Sağlama toplamı bu bilgisayarın yedek geçmişinde kayıtlı mı. */
    checksumKnown: z.boolean()
  }),
  z.object({ status: z.literal('cancelled') })
])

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
