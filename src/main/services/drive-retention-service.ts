import type Database from 'better-sqlite3'
import { BackupKind } from '@shared/constants/backup'
import { planRetention, type RetentionPolicy } from '../backup/retention'
import type { DriveClient, DriveUploadedFile } from '../google/drive-client'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { BACKUP_FILE_PATTERN } from './backup-service'
import type { DriveFolderService } from './drive-folder-service'
import { SHA256_PROPERTY } from './drive-upload-service'

const NAME_TIME = /^mht-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-/
const KINDS: ReadonlySet<string> = new Set(Object.values(BackupKind))

/** Yedek adındaki zamanı (yedeğin alındığı yerel saat) okur; okunamazsa null. */
export function backupTimeFromName(name: string): Date | null {
  const m = NAME_TIME.exec(name)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number]
  const date = new Date(y, mo - 1, d, h, mi)
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : null
}

export interface DriveBackupCandidate {
  file: DriveUploadedFile
  kind: BackupKind
  createdAt: Date
  sha256: string
}

/**
 * Uygulamanın yüklediği yedek mi: ad kalıbı tutuyor, yükleme sırasında yazılan sha256 ve tür
 * özellikleri var. Bunlardan biri eksikse dosyaya dokunulmaz.
 */
export function asCandidate(file: DriveUploadedFile): DriveBackupCandidate | null {
  if (!BACKUP_FILE_PATTERN.test(file.name)) return null
  const sha256 = file.appProperties?.[SHA256_PROPERTY]
  const kind = file.appProperties?.['kind']
  if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256) || !kind || !KINDS.has(kind)) return null
  const createdAt = backupTimeFromName(file.name)
  if (!createdAt) return null
  return { file, kind: kind as BackupKind, createdAt, sha256 }
}

export interface DriveRetentionDeps {
  client: DriveClient
  folders: DriveFolderService
  /** Yereldeki saklama ayarlarının aynısı (SRS: yerel ve Drive'da aynı kural). */
  policy: () => RetentionPolicy
  bookkeeping?: <T>(fn: () => T) => T
  now?: () => Date
  log?: Logger
}

/**
 * Drive'daki "MHT Yedekleri" klasörüne yerel saklama kuralını uygular (S5-A5.3).
 * - Yalnızca uygulamanın yüklediği, adı `mht-*.db.gz` kalıbına uyan ve sha256/tür özelliği olan
 *   dosyalar değerlendirilir; diğer dosyalara dokunulmaz.
 * - Silinecekler kalıcı silinmez, Drive çöp kutusuna taşınır (30 gün içinde geri alınabilir).
 * - BackupLog'daki DRIVE/OK satırı silinmez, `pruned_at` ile işaretlenir.
 * - Hata fırlatmaz: temizlik başarısız olsa da yükleme etkilenmez, bir sonraki turda yeniden denenir.
 */
export class DriveRetentionService {
  private readonly backups: BackupLogRepository
  private readonly now: () => Date
  private readonly log: Logger
  private readonly bookkeeping: <T>(fn: () => T) => T
  private running: Promise<{ trashed: number }> | null = null

  constructor(
    db: Database.Database,
    private readonly deps: DriveRetentionDeps
  ) {
    this.backups = new BackupLogRepository(db)
    this.now = deps.now ?? (() => new Date())
    this.log = deps.log ?? noopLogger
    this.bookkeeping = deps.bookkeeping ?? ((fn) => fn())
  }

  /** Temizliği çalıştırır; aynı anda tek temizlik. Çöpe taşınan dosya sayısını döndürür. */
  apply(): Promise<{ trashed: number }> {
    this.running ??= this.run().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async run(): Promise<{ trashed: number }> {
    let trashed = 0
    try {
      const folderId = await this.deps.folders.ensureFolder()
      const candidates = (await this.deps.client.listFolderFiles(folderId))
        .map(asCandidate)
        .filter((c): c is DriveBackupCandidate => c !== null)
      const plan = planRetention(
        candidates.map((c, i) => ({ id: i, kind: c.kind, createdAt: c.createdAt })),
        this.now(),
        this.deps.policy()
      )
      for (const index of plan.remove) {
        const c = candidates[index]
        if (!c) continue
        try {
          await this.deps.client.trashFile(c.file.id)
          trashed++
          this.bookkeeping(() => {
            this.backups.markDrivePruned(c.file.name, c.sha256, this.now().toISOString())
          })
        } catch (err) {
          this.log.warn('Drive’daki eski yedek çöpe taşınamadı', { error: err })
        }
      }
      if (trashed > 0) {
        this.log.info(`Saklama kuralıyla Drive’daki ${String(trashed)} eski yedek çöpe taşındı`)
      }
    } catch (err) {
      this.log.warn('Drive saklama kuralı uygulanamadı', { error: err })
    }
    return { trashed }
  }
}
