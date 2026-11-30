import { z } from 'zod'
import { BackupKind, BackupStatus, BackupTarget } from '../constants/backup'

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
