import type Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  BackupFailureReason,
  type BackupLogRecord,
  BackupStatus,
  BackupTarget,
  DriveUploadStatus
} from '@shared/constants/backup'
import { AppErrorCode } from '@shared/constants/error-codes'
import { AppError } from '../errors/app-error'
import { type DriveClient, DriveError, DriveFailure } from '../google/drive-client'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import type { DriveFolderService } from './drive-folder-service'

/** İlk yeniden deneme beklemesi; her başarısız denemede ikiye katlanır. */
export const DRIVE_RETRY_BASE_MS = 60 * 1000
/** En uzun bekleme (1, 2, 4, 8, 16, 32 dk, sonra saatte bir). */
export const DRIVE_RETRY_MAX_MS = 60 * 60 * 1000
/** Geçici sayılmayan hatalarda kalıcı hataya düşmeden önceki deneme sayısı. */
export const DRIVE_MAX_PERMANENT_ATTEMPTS = 3

export const BACKUP_MIME = 'application/gzip'
/** Drive dosyasına yazılan sağlama toplamı özelliğinin adı. */
export const SHA256_PROPERTY = 'sha256'

/** Drive kaydına yazılan neden kodları: Drive hataları + yerel nedenler. */
export type DriveUploadErrorCode =
  | DriveFailure
  | typeof BackupFailureReason.CHECKSUM_MISMATCH
  | typeof BackupFailureReason.SOURCE_MISSING

/** `attempts` başarısız denemeden sonraki bekleme: 1, 2, 4 ... dk, en fazla 60 dk. */
export function retryDelayMs(attempts: number): number {
  const exp = Math.max(0, attempts - 1)
  return Math.min(DRIVE_RETRY_MAX_MS, DRIVE_RETRY_BASE_MS * 2 ** Math.min(exp, 20))
}

/** Bağlantı/sunucu kaynaklı, kendiliğinden düzelebilecek hatalar: süresiz yeniden denenir. */
const TRANSIENT: ReadonlySet<string> = new Set([
  DriveFailure.NETWORK,
  DriveFailure.RATE_LIMIT,
  DriveFailure.SERVER,
  DriveFailure.STORAGE_FULL,
  DriveFailure.AUTH
])

class UploadCheckError extends Error {
  constructor() {
    super(BackupFailureReason.CHECKSUM_MISMATCH)
    this.name = 'UploadCheckError'
  }
}

export interface DriveUploadDeps {
  client: DriveClient
  folders: DriveFolderService
  backupDir: string
  appVersion: string
  /** Google hesabı bağlı mı; değilse kuyruk çalışmaz. */
  isConnected: () => boolean
  /** Kayıtlı Google bağlantısının okunması bitince çözülür. */
  whenReady?: () => Promise<void>
  /**
   * Kuyruk yazmaları veri değişikliği sayılmasın (yoksa her yükleme yeni saatlik yedek tetikler).
   * Uygulamada `BackupScheduler.excludeFromChanges`.
   */
  bookkeeping?: <T>(fn: () => T) => T
  now?: () => Date
  log?: Logger
  /**
   * Yükleme turu bittiğinde (en az bir dosya gönderildiyse) Drive'daki eski yedekleri temizler
   * (S5-A5.3). Hata fırlatmamalıdır; temizlik yüklemeyi engellemez.
   */
  retention?: { apply(): Promise<unknown> }
  /**
   * İşletim sistemine göre bilgisayar ağa bağlı mı (Electron `net.isOnline`). Verilirse ağ hatasından
   * sonra düzenli bakılır; bağlantı gelince bekleme süresi beklenmeden kuyruk hemen boşaltılır.
   */
  isOnline?: () => boolean
  onlinePollMs?: number
  /**
   * Yedek Drive'a gönderilsin mi (verilmezse hepsi). Kurulumda (kullanıcı yokken) boş veritabanının
   * geri yükleme öncesi yedeği gönderilmez; yoksa Drive'daki en yeni yedek boş veri olurdu.
   */
  shouldUpload?: (record: BackupLogRecord) => boolean
}

/** Ağ hatasından sonra bağlantının gelip gelmediğine bakma aralığı. */
export const ONLINE_POLL_MS = 30 * 1000

/**
 * Yerel yedekleri Google Drive'daki "MHT Yedekleri" klasörüne yükleyen kuyruk (S5-A5.2).
 * - Her başarılı yerel yedek, Google bağlıysa kuyruğa girer; kuyruk veritabanında tutulur, uygulama
 *   kapanıp açılınca kaldığı yerden devam eder.
 * - Aynı anda tek yükleme; zamanı gelmiş bekleyenlerden en yeni yedek önce gider.
 * - Yüklemeden önce yerel dosyanın sha256'sı yedek kaydıyla karşılaştırılır; tutmuyorsa gönderilmez.
 * - Yüklemeden sonra Drive'daki boyut ve md5 yerel dosyayla karşılaştırılır; sha256 dosyanın
 *   appProperties'ine yazılır (yarıda kalan işlemden sonra aynı dosya ikinci kez gönderilmez).
 * - Geçici hatalar 1, 2, 4 ... 60 dk arayla süresiz denenir; diğer hatalar 3 denemede kalıcı hata.
 *   Yerel dosya saklama kuralıyla silinirse bekleyen kayıt düşürülür.
 * - Google bağlı değilse hiçbir şey yapmaz; uygulama ve yerel yedek etkilenmez.
 */
export class DriveUploadService {
  private readonly queue: DriveUploadQueueRepository
  private readonly backups: BackupLogRepository
  private readonly now: () => Date
  private readonly log: Logger
  private readonly bookkeeping: <T>(fn: () => T) => T
  private timer: ReturnType<typeof setTimeout> | null = null
  private onlineWatch: ReturnType<typeof setInterval> | null = null
  private draining: Promise<void> | null = null
  private rerun = false
  private stopped = false

  constructor(
    private readonly db: Database.Database,
    private readonly deps: DriveUploadDeps
  ) {
    this.queue = new DriveUploadQueueRepository(db)
    this.backups = new BackupLogRepository(db)
    this.now = deps.now ?? (() => new Date())
    this.log = deps.log ?? noopLogger
    this.bookkeeping = deps.bookkeeping ?? ((fn) => fn())
  }

  /** Açılışta: kayıtlı bağlantı okunduktan sonra bekleyenleri işlemeye başlar. */
  async start(): Promise<void> {
    await this.deps.whenReady?.()
    this.kick()
  }

  stop(): void {
    this.stopped = true
    this.clearTimer()
    this.stopOnlineWatch()
  }

  /** Yeni yerel yedek alındı: Google bağlıysa kuyruğa ekler ve yüklemeyi başlatır. */
  enqueue(record: BackupLogRecord): void {
    if (this.stopped || !this.deps.isConnected()) return
    if (record.target !== BackupTarget.LOCAL || record.status !== BackupStatus.OK) return
    if (this.deps.shouldUpload && !this.deps.shouldUpload(record)) return
    try {
      this.bookkeeping(() => this.queue.enqueue(record.id, this.iso()))
    } catch (err) {
      this.log.error('Yedek Drive kuyruğuna eklenemedi', { error: err })
      return
    }
    this.kick()
  }

  /**
   * Google hesabı (yeniden) bağlandı: en son yerel yedek kuyruğa girer (daha eskiler yalnızca
   * bilgisayarda kalır), bekleyenler hemen denenir.
   */
  onConnected(): void {
    if (this.stopped) return
    try {
      this.bookkeeping(() => {
        const latest = this.backups.listRetained(BackupTarget.LOCAL)[0]
        if (latest) this.queue.enqueue(latest.id, this.iso())
        this.queue.makeAllPendingDue(this.iso())
      })
    } catch (err) {
      this.log.error('Drive kuyruğu hazırlanamadı', { error: err })
      return
    }
    this.kick()
  }

  /** Kuyruğun özet durumu (bekliyor / gönderildi / hata / düşürüldü sayıları). */
  summary(): Record<DriveUploadStatus, number> {
    return this.queue.countByStatus()
  }

  /** Süren işlem (varsa) bitince çözülür; testler için. */
  async whenIdle(): Promise<void> {
    while (this.draining) await this.draining
  }

  /** Bekleyenleri hemen işlemeye başlar; işlem sürüyorsa bittiğinde bir tur daha döner. */
  kick(): void {
    if (this.stopped) return
    this.clearTimer()
    if (this.draining) {
      this.rerun = true
      return
    }
    this.draining = this.drain()
      .catch((err: unknown) => {
        this.log.error('Drive kuyruğu işlenemedi', { error: err })
      })
      .finally(() => {
        this.draining = null
        if (this.rerun) {
          this.rerun = false
          this.kick()
        } else {
          this.scheduleNext()
        }
      })
  }

  private async drain(): Promise<void> {
    let uploaded = false
    while (!this.stopped && this.db.open && this.deps.isConnected()) {
      this.rerun = false
      const item = this.queue.nextDue(this.iso())
      if (!item) break
      const keepGoing = await this.uploadOne(item.id, item.backupLogId, item.attempts)
      if (!keepGoing) return
      if (this.queue.getById(item.id)?.status === DriveUploadStatus.UPLOADED) uploaded = true
    }
    if (uploaded && !this.stopped && this.db.open && this.deps.retention) {
      await this.deps.retention.apply().catch((err: unknown) => {
        this.log.warn('Drive temizliği başarısız', { error: err })
      })
    }
  }

  /** Bir kaydı yükler. Bağlantı sorunu gibi tüm kuyruğu etkileyen bir hatada false döner. */
  private async uploadOne(id: number, backupLogId: number, attempts: number): Promise<boolean> {
    const record = this.backups.getById(backupLogId)
    const fileName = record?.fileName
    const path = fileName ? join(this.deps.backupDir, fileName) : null
    if (!record || !fileName || !path || !record.sha256 || record.prunedAt || !existsSync(path)) {
      this.bookkeeping(() => {
        this.queue.markDropped(id, BackupFailureReason.SOURCE_MISSING, this.iso())
      })
      this.log.info('Yerel dosyası kalmayan yedek Drive kuyruğundan çıkarıldı')
      return true
    }

    try {
      const folderId = await this.deps.folders.ensureFolder()
      const existing = (
        await this.deps.client.findByAppProperty(folderId, SHA256_PROPERTY, record.sha256)
      ).find((f) => f.name === fileName && Number(f.size) === record.sizeBytes)
      const fileId = existing?.id ?? (await this.upload(folderId, record, fileName, path))
      if (!this.db.open) return false
      this.bookkeeping(() => {
        this.db.transaction(() => {
          this.queue.markUploaded(id, fileId, this.iso())
          this.backups.insert({
            kind: record.kind,
            target: BackupTarget.DRIVE,
            status: BackupStatus.OK,
            fileName,
            sizeBytes: record.sizeBytes,
            sha256: record.sha256,
            errorCode: null,
            appVersion: this.deps.appVersion,
            createdAt: this.iso()
          })
        })()
      })
      this.stopOnlineWatch()
      this.log.info(existing ? 'Yedek Drive’da zaten vardı; kaydedildi' : 'Yedek Drive’a yüklendi')
      return true
    } catch (err) {
      if (!this.db.open) return false
      return this.handleFailure(id, record, attempts, err)
    }
  }

  private async upload(
    folderId: string,
    record: BackupLogRecord,
    fileName: string,
    path: string
  ): Promise<string> {
    const content = await readFile(path)
    // Bilgisayardaki dosya sonradan bozulduysa gönderilmez: Drive'da sağlam sanılan bozuk kopya olmaz.
    if (createHash('sha256').update(content).digest('hex') !== record.sha256) {
      throw new UploadCheckError()
    }
    const md5 = createHash('md5').update(content).digest('hex')
    const file = await this.deps.client.uploadFile({
      folderId,
      name: fileName,
      mimeType: BACKUP_MIME,
      content,
      appProperties: {
        [SHA256_PROPERTY]: record.sha256,
        kind: record.kind,
        appVersion: record.appVersion
      }
    })
    if (Number(file.size) !== content.byteLength || file.md5Checksum !== md5) {
      // Bozuk kopya Drive'da bırakılmaz; çöp kutusuna taşınır (kalıcı silinmez).
      await this.deps.client.trashFile(file.id).catch(() => undefined)
      throw new UploadCheckError()
    }
    return file.id
  }

  private handleFailure(
    id: number,
    record: BackupLogRecord,
    attempts: number,
    err: unknown
  ): boolean {
    const code = this.errorCode(err)
    const now = this.iso()

    // Bağlantı kesildi veya Google izni geri alındı: deneme sayılmaz, yeniden bağlanınca devam eder.
    if (code === DriveFailure.AUTH && !this.deps.isConnected()) {
      this.bookkeeping(() => {
        this.queue.postpone(id, now, code, now)
      })
      this.log.warn('Drive yüklemesi bekletildi: Google bağlantısı yok', { code })
      return false
    }

    if (code === BackupFailureReason.SOURCE_MISSING) {
      this.bookkeeping(() => {
        this.queue.markDropped(id, code, now)
      })
      this.log.info('Yerel dosyası kalmayan yedek Drive kuyruğundan çıkarıldı')
      return true
    }

    const failed = attempts + 1
    const next = new Date(this.now().getTime() + retryDelayMs(failed)).toISOString()
    if (TRANSIENT.has(code)) {
      this.bookkeeping(() => {
        this.db.transaction(() => {
          this.queue.markAttemptFailed(id, {
            status: DriveUploadStatus.PENDING,
            errorCode: code,
            nextAttemptAt: next,
            now
          })
          // Diğer bekleyenler de aynı sorunla karşılaşır: deneme sayılmadan aynı zamana ertelenir.
          this.queue.postponeDueUntil(next, now)
        })()
      })
      this.log.warn(`Drive yüklemesi başarısız (${String(failed)}. deneme); yeniden denenecek`, {
        code
      })
      if (code === DriveFailure.NETWORK) this.startOnlineWatch()
      // Bağlantı sorunu diğer dosyaları da etkiler; bu tur durur, bir sonraki zamanda devam eder.
      return false
    }

    if (failed >= DRIVE_MAX_PERMANENT_ATTEMPTS) {
      this.bookkeeping(() => {
        this.db.transaction(() => {
          this.queue.markAttemptFailed(id, {
            status: DriveUploadStatus.FAILED,
            errorCode: code,
            now
          })
          this.backups.insert({
            kind: record.kind,
            target: BackupTarget.DRIVE,
            status: BackupStatus.FAILED,
            fileName: record.fileName,
            sizeBytes: null,
            sha256: null,
            errorCode: code,
            appVersion: this.deps.appVersion,
            createdAt: now
          })
        })()
      })
      this.log.error('Yedek Drive’a yüklenemedi; yeniden denenmeyecek', { code })
    } else {
      this.bookkeeping(() => {
        this.queue.markAttemptFailed(id, {
          status: DriveUploadStatus.PENDING,
          errorCode: code,
          nextAttemptAt: next,
          now
        })
      })
      this.log.warn(`Drive yüklemesi başarısız (${String(failed)}. deneme); yeniden denenecek`, {
        code
      })
    }
    return true
  }

  private errorCode(err: unknown): DriveUploadErrorCode {
    if (err instanceof DriveError) return err.reason
    if (err instanceof UploadCheckError) return BackupFailureReason.CHECKSUM_MISMATCH
    // Erişim belirteci alınamadı. Bağlantı kaydı duruyorsa yenileme isteği Google'a ulaşamamıştır
    // (ör. Wi-Fi kapalı): ağ hatası. Kayıt silindiyse (izin geri alındı) yetki hatası.
    if (err instanceof AppError && err.code === AppErrorCode.GOOGLE_AUTH_FAILED) {
      return this.deps.isConnected() ? DriveFailure.NETWORK : DriveFailure.AUTH
    }
    // Yanıt gövdesi okunurken bağlantı koptu veya zaman aşımı oldu.
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      return DriveFailure.NETWORK
    }
    if (err instanceof TypeError && /fetch failed|terminated|network/i.test(err.message)) {
      return DriveFailure.NETWORK
    }
    if ((err as NodeJS.ErrnoException | null)?.code === 'ENOENT') {
      return BackupFailureReason.SOURCE_MISSING
    }
    return DriveFailure.OTHER
  }

  /** En erken bekleyen kaydın zamanına kurulur; bekleyen yoksa zamanlayıcı yoktur. */
  private scheduleNext(): void {
    if (this.stopped || !this.db.open || !this.deps.isConnected()) return
    const earliest = this.queue.earliestPending()
    if (!earliest) return
    const delay = Math.max(0, Date.parse(earliest) - this.now().getTime())
    this.timer = setTimeout(
      () => {
        this.timer = null
        this.kick()
      },
      Math.min(delay, DRIVE_RETRY_MAX_MS)
    )
    this.timer.unref()
  }

  /**
   * Ağ hatasından sonra: bilgisayar önce çevrimdışı görünür, sonra yeniden çevrimiçi olursa
   * bekleme süresi beklenmeden kuyruk hemen boşaltılır. `isOnline` verilmemişse yalnızca
   * yeniden deneme zamanlayıcısı çalışır.
   */
  private startOnlineWatch(): void {
    const isOnline = this.deps.isOnline
    if (!isOnline || this.onlineWatch || this.stopped) return
    let sawOffline = false
    this.onlineWatch = setInterval(() => {
      if (this.stopped || !this.db.open) {
        this.stopOnlineWatch()
        return
      }
      if (!isOnline()) {
        sawOffline = true
        return
      }
      if (!sawOffline) return
      this.stopOnlineWatch()
      this.log.info('İnternet bağlantısı geldi; Drive kuyruğu hemen deneniyor')
      try {
        this.bookkeeping(() => {
          this.queue.makeAllPendingDue(this.iso())
        })
      } catch (err) {
        this.log.error('Drive kuyruğu hazırlanamadı', { error: err })
        return
      }
      this.kick()
    }, this.deps.onlinePollMs ?? ONLINE_POLL_MS)
    this.onlineWatch.unref()
  }

  private stopOnlineWatch(): void {
    if (this.onlineWatch) clearInterval(this.onlineWatch)
    this.onlineWatch = null
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private iso(): string {
    return this.now().toISOString()
  }
}
