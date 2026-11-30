import type Database from 'better-sqlite3'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  BACKUP_RETENTION_DAYS_KEY,
  BACKUP_RETENTION_WEEKS_KEY,
  type BackupKind,
  type BackupLogRecord,
  BackupFailureReason,
  BackupStatus,
  BackupTarget
} from '@shared/constants/backup'
import { BackupFailedError, createBackupSnapshot } from '../backup/backup-engine'
import {
  DEFAULT_RETENTION,
  parseRetentionSetting,
  planRetention,
  type RetentionPolicy
} from '../backup/retention'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { SettingRepository } from '../repositories/setting-repository'

/** Uygulamanın ürettiği yedek dosyası adı; temizlik yalnızca bu kalıba uyan dosyaları siler. */
export const BACKUP_FILE_PATTERN = /^mht-\d{8}-\d{4}-[0-9A-Za-z.+-]+\.db\.gz$/

export interface BackupServiceOptions {
  backupDir: string
  appVersion: string
  now?: () => Date
  log?: Logger
}

/**
 * Yerel yedek alır ve her denemeyi (başarılı veya başarısız) `BackupLog`'a yazar.
 * Oturum denetimi bu sınıfı çağıran IPC katmanındadır; zamanlayıcı ve kapanış oturumsuz çağırır.
 */
export class BackupService {
  private readonly repo: BackupLogRepository
  private readonly settings: SettingRepository
  private readonly now: () => Date
  private readonly log: Logger

  constructor(
    private readonly db: Database.Database,
    private readonly options: BackupServiceOptions,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.settings = new SettingRepository(db)
    this.now = options.now ?? (() => new Date())
    this.log = options.log ?? noopLogger
  }

  /** Yerel yedeklerin klasörü (veri klasörüyle aynı diskte). */
  get backupDir(): string {
    return this.options.backupDir
  }

  get appVersion(): string {
    return this.options.appVersion
  }

  /** Yedek alır; başarılıysa OK kaydını döndürür, başarısızsa FAILED kaydı yazıp hatayı yeniden fırlatır. */
  async createLocalBackup(kind: BackupKind): Promise<BackupLogRecord> {
    try {
      const snap = await createBackupSnapshot(this.db, {
        backupDir: this.options.backupDir,
        appVersion: this.options.appVersion,
        now: this.now,
        log: this.log
      })
      return this.repo.insert({
        kind,
        target: BackupTarget.LOCAL,
        status: BackupStatus.OK,
        fileName: snap.fileName,
        sizeBytes: snap.sizeBytes,
        sha256: snap.sha256,
        errorCode: null,
        appVersion: this.options.appVersion,
        createdAt: snap.createdAt.toISOString()
      })
    } catch (err) {
      this.recordFailure(kind, err)
      throw err
    }
  }

  list(page = 1, pageSize = 50): { items: BackupLogRecord[]; total: number } {
    return this.repo.list(page, pageSize)
  }

  /**
   * Yedekler klasöründeki başarılı ve silinmemiş yerel yedeğin kaydını ve dosya yolunu döndürür.
   * Kayıt yoksa, yerel değilse, saklama kuralıyla silindiyse veya dosya yoksa NOT_FOUND fırlatır.
   */
  resolveLocalBackup(id: number): { record: BackupLogRecord; path: string } {
    const record = this.repo.getById(id)
    const fileName = record?.fileName
    if (
      !record ||
      !fileName ||
      record.target !== BackupTarget.LOCAL ||
      record.status !== BackupStatus.OK ||
      record.prunedAt !== null ||
      !BACKUP_FILE_PATTERN.test(fileName)
    ) {
      throw AppError.notFound('Yedek bulunamadı. Listeyi yenileyip başka bir yedek seçin.')
    }
    const path = join(this.options.backupDir, fileName)
    if (!existsSync(path)) {
      throw AppError.notFound(
        'Yedek dosyası Yedekler klasöründe bulunamadı. Listeyi yenileyip başka bir yedek seçin.'
      )
    }
    return { record, path }
  }

  /**
   * Yedeğin klasöre/USB'ye kopyalanma sonucunu FOLDER satırı olarak yazar. Hedef klasörün yolu
   * yazılmaz (kişisel veri içerebilir); dosya adı ve sağlama toplamı kaynakla aynıdır.
   */
  recordFolderCopy(
    source: BackupLogRecord,
    result: { ok: true; fileName: string; sizeBytes: number } | { ok: false; reason: string }
  ): BackupLogRecord {
    const base = {
      kind: source.kind,
      target: BackupTarget.FOLDER,
      appVersion: this.options.appVersion,
      createdAt: this.now().toISOString()
    }
    return result.ok
      ? this.repo.insert({
          ...base,
          status: BackupStatus.OK,
          fileName: result.fileName,
          sizeBytes: result.sizeBytes,
          sha256: source.sha256,
          errorCode: null
        })
      : this.repo.insert({
          ...base,
          status: BackupStatus.FAILED,
          fileName: source.fileName,
          sizeBytes: null,
          sha256: null,
          errorCode: result.reason
        })
  }

  /** Setting tablosundaki saklama ayarları; geçersiz değerde varsayılan. */
  retentionPolicy(): RetentionPolicy {
    return {
      keepAllDays: parseRetentionSetting(
        this.settings.get(BACKUP_RETENTION_DAYS_KEY),
        DEFAULT_RETENTION.keepAllDays,
        1,
        365
      ),
      keepWeeklyWeeks: parseRetentionSetting(
        this.settings.get(BACKUP_RETENTION_WEEKS_KEY),
        DEFAULT_RETENTION.keepWeeklyWeeks,
        0,
        104
      ),
      keepPreRestore: DEFAULT_RETENTION.keepPreRestore
    }
  }

  /**
   * Yerel yedeklere saklama kuralını uygular: silinecek dosyaları Yedekler klasöründen kaldırır ve
   * BackupLog satırını silmeden `pruned_at` ile işaretler. Senkrondur; hata fırlatmaz (yedeği bozmaz).
   * Yalnızca bu uygulamanın ürettiği adlara uyan dosyalara dokunur.
   */
  applyRetention(): { removed: number } {
    let removed = 0
    try {
      const entries = this.repo.listRetained(BackupTarget.LOCAL)
      const plan = planRetention(
        entries.map((e) => ({ id: e.id, kind: e.kind, createdAt: new Date(e.createdAt) })),
        this.now(),
        this.retentionPolicy()
      )
      const byId = new Map(entries.map((e) => [e.id, e]))
      const prunedAt = this.now().toISOString()
      for (const id of plan.remove) {
        const fileName = byId.get(id)?.fileName
        if (!fileName || !BACKUP_FILE_PATTERN.test(fileName)) continue
        try {
          rmSync(join(this.options.backupDir, fileName), { force: true })
          this.repo.markPruned(id, prunedAt)
          removed++
        } catch (err) {
          // Dosya kullanımdaysa (ör. kopyalanıyor) bir sonraki temizlikte yeniden denenir.
          this.log.warn('Eski yedek silinemedi', { error: err })
        }
      }
      if (removed > 0) this.log.info(`Saklama kuralıyla ${removed} eski yedek silindi`)
    } catch (err) {
      this.log.error('Saklama kuralı uygulanamadı', { error: err })
    }
    return { removed }
  }

  private recordFailure(kind: BackupKind, err: unknown): void {
    const reason = err instanceof BackupFailedError ? err.reason : BackupFailureReason.UNKNOWN
    try {
      this.repo.insert({
        kind,
        target: BackupTarget.LOCAL,
        status: BackupStatus.FAILED,
        fileName: null,
        sizeBytes: null,
        sha256: null,
        errorCode: reason,
        appVersion: this.options.appVersion,
        createdAt: this.now().toISOString()
      })
    } catch (logErr) {
      // Disk doluysa kayıt da yazılamayabilir; asıl hata yine de çağırana iletilir.
      this.log.error('Başarısız yedek kaydı yazılamadı', { error: logErr })
    }
  }
}
