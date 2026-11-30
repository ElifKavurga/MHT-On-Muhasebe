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
