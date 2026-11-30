import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { rmSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { BackupKind, type BackupLogRecord } from '@shared/constants/backup'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { sha256File } from '../backup/backup-engine'
import type { BackupScheduler } from '../backup/backup-scheduler'
import {
  removeRestoreMarker,
  replaceDatabaseFile,
  writeRestoreMarker
} from '../backup/restore-swap'
import {
  RestoreRejectedError,
  type VerifiedBackup,
  verifyBackupFile
} from '../backup/backup-verify'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import { DriveUploadQueueRepository } from '../repositories/drive-upload-queue-repository'
import type { BackupService } from './backup-service'
import { BACKUP_UNAVAILABLE_MESSAGE } from './manual-backup-service'

/** Kullanıcıya geri yüklenecek dosyayı seçtirir; vazgeçerse null. Pencere main süreçte açılır. */
export type ChooseFile = () => Promise<string | null>

/** Uygulamanın ürettiği adlar değişmiş olabilir (kullanıcı yeniden adlandırmış); yalnızca uzantı aranır. */
const RESTORE_FILE_PATTERN = /\.db\.gz$/i

export const RESTORE_BUSY_MESSAGE =
  'Şu anda başka bir yedek veya geri yükleme sürüyor. Birkaç saniye sonra tekrar deneyin.'
export const RESTORE_SWAP_FAILED_MESSAGE =
  'Geri yükleme tamamlanamadı; mevcut veri korunuyor. Uygulama yeniden başlatılıyor.'

/** Açık veritabanı bağlantısının geri yükleme için gereken kısmı (testte sahtesi verilir). */
export interface DatabaseHandle {
  /** Veritabanı dosyasının yolu. */
  readonly dbPath: string
  /** Bağlantıyı kapatır (WAL içeriği ana dosyaya yazılır). */
  close(): void
  /** Uygulamayı kısa bir süre sonra yeniden başlatır (yanıt arayüze ulaşsın diye). */
  relaunch(): void
}

export interface RestoreServiceOptions {
  /** Uygulamanın bildiği en yüksek migration sürümü. */
  appSchemaVersion: number
  scheduler: BackupScheduler | null
  database: DatabaseHandle | null
  log?: Logger
}

/** Geri yüklemeye hazırlanmış kaynak: dosya yolu yalnızca main süreçte tutulur. */
export interface RestoreSource {
  path: string
  fileName: string
  sizeBytes: number
  /** Kayıtlı yedekse BackupLog kaydı; diskten seçilen kayıtsız dosyada null. */
  record: BackupLogRecord | null
  /** Dosyanın gerçek SHA-256 özeti (diskten seçilende hesaplanır, kayıtlıda kayıttan gelir). */
  sha256: string | null
}

interface PickedFile {
  token: string
  path: string
  fileName: string
  sizeBytes: number
  sha256: string
  record: BackupLogRecord | null
  /** Drive'dan indirilen geçici dosya: yeni seçimde veya geri yükleme başlayınca silinir. */
  temporary: boolean
}

/** Seçilen/indirilen dosyanın arayüze giden bilgisi (yol gitmez). */
export type PickedFileInfo = Extract<IpcResponse<'backup:pick-restore-file'>, { status: 'picked' }>

/**
 * Yedekten geri yükleme: kaynak seçimi (S5-A3.1), bütünlük kontrolü (S5-A3.2), mevcut verinin
 * yedeklenmesi, dosyanın değiştirilmesi ve yeniden başlatma (S5-A3.3). Diskten seçilen dosyanın yolu
 * arayüze gönderilmez; arayüz yalnızca rastgele bir kimlik (token) alır ve onayda onu geri yollar.
 */
export class RestoreService {
  private readonly repo: BackupLogRepository
  private readonly driveQueue: DriveUploadQueueRepository
  /** Tek kullanıcılı uygulamada aynı anda tek seçili dosya yeterlidir; yeni seçim eskisini geçersiz kılar. */
  private picked: PickedFile | null = null
  private readonly log: Logger
  private restoring = false

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly backups: BackupService | null,
    private readonly chooseFile: ChooseFile,
    private readonly options: RestoreServiceOptions,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.driveQueue = new DriveUploadQueueRepository(db)
    this.log = options.log ?? noopLogger
  }

  async pickFile(): Promise<IpcResponse<'backup:pick-restore-file'>> {
    this.session.require()
    return this.pickFileUnchecked()
  }

  /**
   * Oturum denetimi olmadan dosya seçtirir. Yalnızca kurulum sihirbazından (kullanıcı yokken,
   * denetim çağıranda: `SetupRestoreService`) çağrılır.
   */
  async pickFileUnchecked(): Promise<IpcResponse<'backup:pick-restore-file'>> {
    const path = await this.chooseFile()
    if (!path) return { status: 'cancelled' }
    const fileName = basename(path)
    if (!RESTORE_FILE_PATTERN.test(fileName)) {
      throw AppError.validation(
        'Seçilen dosya bir MHT yedeği değil. Uzantısı .db.gz olan dosyayı seçin.',
        {
          file: ['Uzantı .db.gz olmalı']
        }
      )
    }
    let sizeBytes: number
    let modifiedAt: string
    let sha256: string
    try {
      const info = await stat(path)
      if (!info.isFile()) throw new Error('not a file')
      sizeBytes = info.size
      modifiedAt = info.mtime.toISOString()
      sha256 = await sha256File(path)
    } catch {
      throw AppError.notFound(
        'Seçilen dosya okunamadı. USB bellek takılı mı kontrol edip yeniden seçin.'
      )
    }
    const record = this.repo.findOkBySha256(sha256)
    return this.remember(
      { path, fileName, sizeBytes, sha256, record, temporary: false },
      modifiedAt
    )
  }

  /**
   * Drive'dan indirilip sağlama toplamı Drive'daki değerle tutan dosyayı geri yükleme kaynağı olarak
   * kaydeder (S5-A6.1). Sonrası diskten seçilen dosyayla aynıdır (`source: 'file'`).
   */
  registerDownloaded(file: {
    path: string
    fileName: string
    sizeBytes: number
    sha256: string
    createdAt: string
  }): PickedFileInfo {
    return this.remember(
      {
        path: file.path,
        fileName: file.fileName,
        sizeBytes: file.sizeBytes,
        sha256: file.sha256,
        record: null,
        temporary: true
      },
      file.createdAt,
      true
    )
  }

  private remember(
    file: Omit<PickedFile, 'token'>,
    modifiedAt: string,
    checksumKnown = file.record !== null
  ): PickedFileInfo {
    this.discardPicked()
    const token = randomBytes(16).toString('hex')
    this.picked = { ...file, token }
    return {
      status: 'picked',
      token,
      fileName: file.fileName,
      sizeBytes: file.sizeBytes,
      modifiedAt,
      checksumKnown
    }
  }

  /** Önceki seçim Drive'dan indirilmiş geçici dosyaysa silinir. */
  private discardPicked(): void {
    const old = this.picked
    this.picked = null
    if (old?.temporary) rmSync(old.path, { force: true })
  }

  /** Onaydan sonra çağrılacak kaynağı çözer; geçersizse ne yapılacağını söyleyen hata fırlatır. */
  resolveSource(request: IpcRequest<'backup:restore'>): RestoreSource {
    if (request.source === 'backup') {
      if (!this.backups) throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
      const { record, path } = this.backups.resolveLocalBackup(request.backupId)
      return {
        path,
        fileName: record.fileName ?? basename(path),
        sizeBytes: record.sizeBytes ?? 0,
        record,
        sha256: record.sha256
      }
    }
    const picked = this.picked
    if (!picked || picked.token !== request.token) {
      throw AppError.notFound('Seçilen dosya artık geçerli değil. Dosyayı yeniden seçin.')
    }
    return {
      path: picked.path,
      fileName: picked.fileName,
      sizeBytes: picked.sizeBytes,
      record: picked.record,
      sha256: picked.sha256
    }
  }

  /**
   * Kaynağı bütünlük kontrolünden geçirir (S5-A3.2). Geçmezse ne olduğunu söyleyen
   * `BACKUP_INVALID` hatası döner ve geri yükleme yapılmaz (BR-13). Geçici dosya her durumda silinir.
   * Kayıtlı yedekte beklenen sağlama toplamı kayıttan, seçilen dosyada seçildiği anki değerden gelir;
   * kayıtsız dosya uyarıyla kabul edilir (S5-A3.1 kararı), ama seçildikten sonra değişmişse reddedilir.
   */
  async verify(request: IpcRequest<'backup:restore'>): Promise<VerifiedBackup> {
    if (!this.backups) throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
    const source = this.resolveSource(request)
    try {
      return await verifyBackupFile({
        path: source.path,
        expectedSha256: source.sha256,
        appSchemaVersion: this.options.appSchemaVersion,
        // Veritabanıyla aynı klasör: doğrulanan dosya sonra tek adımda (aynı diskte) yerine taşınır.
        workDir: this.options.database
          ? dirname(this.options.database.dbPath)
          : this.backups.backupDir
      })
    } catch (err) {
      if (err instanceof RestoreRejectedError) {
        this.log.warn('Geri yüklenecek yedek reddedildi', { code: err.reason })
      }
      throw err
    }
  }

  /**
   * Geri yükleme (FR-60, BR-13). Sıra:
   * 1) yedek doğrulanır; geçmezse hiçbir şey değişmez,
   * 2) mevcut veriden PRE_RESTORE yedeği alınır; alınamazsa geri yükleme yapılmaz,
   * 3) yedek dosyalarının kaydı ve geri yükleme bilgisi işaret dosyasına yazılır
   *    (yeniden açılışta yeni veritabanına aktarılır, denetim kaydı orada yazılır),
   * 4) zamanlayıcı durur, bağlantı kapanır, dosya değiştirilir (hata olursa eski dosya geri konur),
   * 5) uygulama yeniden başlar.
   */
  async restore(request: IpcRequest<'backup:restore'>): Promise<IpcResponse<'backup:restore'>> {
    const user = this.session.require()
    return this.restoreUnchecked(request, user.userId)
  }

  /**
   * Oturum denetimi olmadan geri yükler; `userId` denetim kaydına yazılır (kurulumda null).
   * Yalnızca `restore` ve kurulum sihirbazı (kullanıcı yokken) çağırır.
   */
  async restoreUnchecked(
    request: IpcRequest<'backup:restore'>,
    userId: number | null
  ): Promise<IpcResponse<'backup:restore'>> {
    const { scheduler, database } = this.options
    if (!this.backups || !scheduler || !database) {
      throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
    }
    if (this.restoring) throw AppError.businessRule(RESTORE_BUSY_MESSAGE)
    this.restoring = true
    let swapping = false
    try {
      const sourceRecord = this.resolveSource(request).record
      const verified = await this.verify(request)
      try {
        const pre = await this.backupCurrentData(scheduler)
        this.writeMarker(database.dbPath, {
          version: 1,
          restoredAt: new Date().toISOString(),
          userId,
          source: {
            sha256: verified.sha256,
            kind: sourceRecord?.kind ?? null,
            checksumKnown: sourceRecord !== null
          },
          backupLog: this.repo.listAll(),
          driveQueue: this.driveQueue.listAll()
        })
        this.log.info(`Geri yükleme başlıyor; önceki veri yedeklendi: ${pre.fileName ?? ''}`)
        swapping = true
        scheduler.suspendForRestore()
        try {
          database.close()
          replaceDatabaseFile(database.dbPath, verified.dbPath)
        } catch (err) {
          removeRestoreMarker(database.dbPath)
          this.log.error('Veritabanı dosyası değiştirilemedi; eski veri korundu', { error: err })
          database.relaunch()
          throw AppError.businessRule(RESTORE_SWAP_FAILED_MESSAGE)
        }
        // Doğrulanmış kopya yerine kondu; Drive'dan indirilen geçici dosyaya artık gerek yok.
        this.discardPicked()
        this.log.info('Yedek geri yüklendi; uygulama yeniden başlatılıyor')
        database.relaunch()
        return { status: 'restarting' }
      } finally {
        verified.discard()
      }
    } finally {
      // Dosya değiştirmeye geçildiyse uygulama yeniden başlayacağı için kilit bırakılmaz.
      if (!swapping) this.restoring = false
    }
  }

  /** İşaret dosyası yazılamazsa bağlantı kapanmadan vazgeçilir; mevcut veri değişmez. */
  private writeMarker(dbPath: string, marker: Parameters<typeof writeRestoreMarker>[1]): void {
    try {
      writeRestoreMarker(dbPath, marker)
    } catch (err) {
      this.log.error('Geri yükleme işaret dosyası yazılamadı', { error: err })
      throw new AppError(
        AppErrorCode.BACKUP_FAILED,
        'Geri yükleme yapılmadı: veri klasörüne yazılamıyor. Diskte yer ve klasör izinlerini kontrol edip tekrar deneyin.'
      )
    }
  }

  /** Geri yüklemeden önce mevcut verinin yedeği (BR-13); alınamazsa geri yükleme yapılmaz. */
  private async backupCurrentData(scheduler: BackupScheduler): Promise<BackupLogRecord> {
    let result
    try {
      result = await scheduler.run(BackupKind.PRE_RESTORE, { force: true })
    } catch (err) {
      const detail = err instanceof AppError ? ` ${err.message}` : ''
      throw new AppError(
        AppErrorCode.BACKUP_FAILED,
        `Geri yükleme yapılmadı, çünkü mevcut veri yedeklenemedi.${detail}`
      )
    }
    if (result.status !== 'created') throw AppError.businessRule(RESTORE_BUSY_MESSAGE)
    return result.record
  }
}
