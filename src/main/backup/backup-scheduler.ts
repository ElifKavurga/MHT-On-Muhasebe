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

/** Kapanış yedeği için en fazla beklenecek süre; aşılırsa uygulama yedeksiz kapanır. */
export const SHUTDOWN_TIMEOUT_MS = 20 * 1000

export type ShutdownResult = 'created' | 'skipped' | 'failed' | 'timeout'

export interface BackupRunOptions {
  /** Değişiklik olmasa da yedek alınır (elle yedek). */
  force?: boolean
  /** Yedek başarılıysa senkron çalışır (ör. denetim kaydı); yazmaları değişiklik sayılmaz. */
  onCreated?: (record: BackupLogRecord) => void
}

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
  /** İç içe hariç tutma pencerelerinde yalnızca en dıştaki sayar (aynı yazma iki kez düşülmesin). */
  private excludeDepth = 0
  private pendingFromPreviousSession = false
  private shutdownTask: Promise<ShutdownResult> | null = null
  /** Kapanış yedeğinden sonra yeni yedek başlatılmaz (bağlantı kapanmak üzere). */
  private closed = false
  /** Her başarılı yedekten sonra senkron çağrılır (ör. Drive kuyruğu); yazmaları değişiklik sayılmaz. */
  private readonly createdListeners: ((record: BackupLogRecord) => void)[] = []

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

  /**
   * Kapanışta bir kez çağrılır: zamanlayıcıyı durdurur, süren yedeği bekler, veri değiştiyse
   * SHUTDOWN yedeği alır. Yedeklenmemiş değişiklik kalmadıysa "temiz kapandı" işaretini yazar;
   * yedek başarısız olur veya süre aşılırsa işaret yazılmaz, sonraki açılışta ilk kontrolde yedek alınır.
   * Hiçbir durumda hata fırlatmaz; kapanış engellenmez. Tekrar çağrılırsa aynı sonucu döndürür.
   */
  shutdown(timeoutMs = SHUTDOWN_TIMEOUT_MS): Promise<ShutdownResult> {
    this.shutdownTask ??= this.runShutdown(timeoutMs)
    return this.shutdownTask
  }

  /**
   * Geri yüklemeden hemen önce: zamanlayıcı durur, yeni yedek başlatılmaz ve kapanış yedeği atlanır
   * (bağlantı kapanıp veritabanı dosyası değiştirilecek). Süren yedek yoksa çağrılmalıdır.
   */
  suspendForRestore(): void {
    this.stop()
    this.closed = true
    this.shutdownTask ??= Promise.resolve<ShutdownResult>('skipped')
  }

  private async runShutdown(timeoutMs: number): Promise<ShutdownResult> {
    this.stop()
    let timeout: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<ShutdownResult>((resolve) => {
      timeout = setTimeout(() => {
        resolve('timeout')
      }, timeoutMs)
    })
    const result = await Promise.race([this.backupForShutdown(), timedOut])
    clearTimeout(timeout)
    this.closed = true

    if (result === 'timeout') {
      this.log.warn('Kapanış yedeği süre sınırında bitmedi')
    } else if (result !== 'failed' && !this.hasUnsavedChanges()) {
      try {
        this.settings.set(CLEAN_SHUTDOWN_KEY, '1')
      } catch (err) {
        this.log.error('Temiz kapanış işareti yazılamadı', { error: err })
      }
    }
    return result
  }

  private async backupForShutdown(): Promise<ShutdownResult> {
    try {
      // Süren (saatlik veya elle) yedek bitene kadar bekle; ardından değişiklik kaldıysa kapanış yedeği al.
      for (;;) {
        if (this.running) await this.running.catch(() => undefined)
        if (this.closed) return 'timeout'
        const result = await this.run(BackupKind.SHUTDOWN)
        if (result.status !== 'busy') return result.status
      }
    } catch {
      return 'failed'
    }
  }

  /**
   * Yedeğin kendi kaydı gibi (ör. klasöre kopya satırı) senkron yazmaları çalıştırır; bu yazmalar
   * veri değişikliği sayılmaz. Daha önce bekleyen değişiklikler bekliyor olarak kalır.
   */
  /** Başarılı her yedekten sonra (saatlik, kapanış, elle) çağrılacak dinleyici ekler. */
  addCreatedListener(listener: (record: BackupLogRecord) => void): void {
    this.createdListeners.push(listener)
  }

  excludeFromChanges<T>(fn: () => T): T {
    if (this.excludeDepth > 0) return fn()
    const before = this.totalChanges()
    this.excludeDepth++
    try {
      return fn()
    } finally {
      this.excludeDepth--
      this.baseline += this.totalChanges() - before
    }
  }

  /** Son başarılı yedekten (veya açılıştan) sonra yedeklenmemiş değişiklik var mı. */
  hasUnsavedChanges(): boolean {
    return this.pendingFromPreviousSession || this.totalChanges() !== this.baseline
  }

  /**
   * Yedek alır. `force` verilmezse değişiklik yoksa atlar. Başka bir yedek sürüyorsa yenisini
   * başlatmaz ('busy'). Yedek hatası çağırana iletilir; değişiklik bekliyor olarak kalır.
   */
  async run(kind: BackupKind, options: BackupRunOptions = {}): Promise<BackupRunResult> {
    if (this.running || this.closed) return { status: 'busy' }
    if (!options.force && !this.hasUnsavedChanges()) return { status: 'skipped' }
    const task = this.execute(kind, options.onCreated)
    this.running = task
    try {
      return await task
    } finally {
      this.running = null
    }
  }

  private async execute(
    kind: BackupKind,
    onCreated?: (record: BackupLogRecord) => void
  ): Promise<BackupRunResult> {
    // VACUUM INTO, createLocalBackup çağrısının senkron kısmında çalışır; anlık görüntü bu sayaçtaki
    // durumu içerir. Sıkıştırma sırasında yapılan yeni yazmalar bir sonraki yedeğe kalır.
    const before = this.totalChanges()
    const record = await this.backups.createLocalBackup(kind)
    // Yalnızca BackupLog satırı eklendiyse sayaç tam bu değerdedir; arada başka yazma olduysa
    // sayaç bunu aşar ve değişiklik bekliyor görünür.
    this.baseline = before + LOG_INSERT_CHANGES
    this.pendingFromPreviousSession = false
    // Saklama temizliği ve çağıranın kayıt işi (ör. denetim kaydı) senkrondur, araya başka yazma
    // giremez; yaptıkları yazmalar yedeğin kendi kaydı sayılır, veri değişikliği sayılmaz.
    this.excludeFromChanges(() => {
      this.backups.applyRetention()
      onCreated?.(record)
      for (const listener of this.createdListeners) {
        try {
          listener(record)
        } catch (err) {
          // Dinleyici hatası (ör. Drive kuyruğu) yedeği başarısız saymaz.
          this.log.error('Yedek sonrası işlem başarısız', { error: err })
        }
      }
    })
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
