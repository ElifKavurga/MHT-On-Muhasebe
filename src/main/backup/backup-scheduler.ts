import type Database from 'better-sqlite3'
import { BackupKind, type BackupLogRecord } from '@shared/constants/backup'
import { type Logger, noopLogger } from '../logging/file-logger'
import { SettingRepository } from '../repositories/setting-repository'
import type { BackupService } from '../services/backup-service'

/** Önceki oturumun düzgün kapanıp kapanmadığı: '1' = temiz kapandı, başka her değer = bilinmiyor/çöktü. */
export const CLEAN_SHUTDOWN_KEY = 'backup.clean_shutdown'

export const HOURLY_INTERVAL_MS = 60 * 60 * 1000

/** Başarılı bir yedekten sonra BackupLog'a eklenen tek satırın `total_changes()` artışı. */
const LOG_INSERT_CHANGES = 1

export type BackupRunResult =
  { status: 'created'; record: BackupLogRecord } | { status: 'skipped' } | { status: 'busy' }

export interface BackupSchedulerOptions {
  intervalMs?: number
  log?: Logger
}

/**
 * Uygulama açıkken saatte bir, veri son başarılı yedekten sonra değiştiyse yerel yedek alır.
 * Değişiklik tespiti: uygulama veritabanına tek bağlantıyla yazar; SQLite `total_changes()` bu
 * bağlantıdaki tüm satır değişikliklerini sayar. Önceki oturum temiz kapanmadıysa (çökme, elektrik
 * kesintisi) yedeklenmemiş değişiklik kalmış sayılır. Aynı anda yalnızca bir yedek çalışır.
 */
export class BackupScheduler {
  private readonly settings: SettingRepository
  private readonly intervalMs: number
  private readonly log: Logger
  private timer: ReturnType<typeof setInterval> | null = null
  private running: Promise<BackupRunResult> | null = null
  private baseline = 0
  private pendingFromPreviousSession = false

  constructor(
    private readonly db: Database.Database,
    private readonly backups: BackupService,
    options: BackupSchedulerOptions = {}
  ) {
    this.settings = new SettingRepository(db)
    this.intervalMs = options.intervalMs ?? HOURLY_INTERVAL_MS
    this.log = options.log ?? noopLogger
  }

  /** Açılışta bir kez çağrılır: önceki oturumun durumunu okur, işareti sıfırlar, zamanlayıcıyı kurar. */
  start(): void {
    if (this.timer) return
    this.pendingFromPreviousSession = this.settings.get(CLEAN_SHUTDOWN_KEY) !== '1'
    this.settings.set(CLEAN_SHUTDOWN_KEY, '0')
    this.baseline = this.totalChanges()
    this.timer = setInterval(() => {
      void this.runScheduled()
    }, this.intervalMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Son başarılı yedekten (veya açılıştan) sonra yedeklenmemiş değişiklik var mı. */
  hasUnsavedChanges(): boolean {
    return this.pendingFromPreviousSession || this.totalChanges() !== this.baseline
  }

  /**
   * Yedek alır. `force` verilmezse değişiklik yoksa atlar. Başka bir yedek sürüyorsa yenisini
   * başlatmaz ('busy'). Yedek hatası çağırana iletilir; değişiklik bekliyor olarak kalır.
   */
  async run(kind: BackupKind, options: { force?: boolean } = {}): Promise<BackupRunResult> {
    if (this.running) return { status: 'busy' }
    if (!options.force && !this.hasUnsavedChanges()) return { status: 'skipped' }
    const task = this.execute(kind)
    this.running = task
    try {
      return await task
    } finally {
      this.running = null
    }
  }

  private async execute(kind: BackupKind): Promise<BackupRunResult> {
    // VACUUM INTO, createLocalBackup çağrısının senkron kısmında çalışır; anlık görüntü bu sayaçtaki
    // durumu içerir. Sıkıştırma sırasında yapılan yeni yazmalar bir sonraki yedeğe kalır.
    const before = this.totalChanges()
    const record = await this.backups.createLocalBackup(kind)
    // Yalnızca BackupLog satırı eklendiyse sayaç tam bu değerdedir; arada başka yazma olduysa
    // sayaç bunu aşar ve değişiklik bekliyor görünür.
    this.baseline = before + LOG_INSERT_CHANGES
    this.pendingFromPreviousSession = false
    return { status: 'created', record }
  }

  private async runScheduled(): Promise<void> {
    try {
      const result = await this.run(BackupKind.HOURLY)
      if (result.status === 'skipped') this.log.info('Saatlik yedek atlandı: değişiklik yok')
    } catch {
      // Hata BackupLog'a ve günlüğe servis tarafından yazıldı; bir sonraki saatte yeniden denenir.
    }
  }

  private totalChanges(): number {
    return this.db.prepare('SELECT total_changes()').pluck().get() as number
  }
}
