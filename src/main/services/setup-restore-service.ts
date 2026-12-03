import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { sha256File } from '../backup/backup-engine'
import { AppError } from '../errors/app-error'
import { isDiskFullError, isLocalWriteError } from '../errors/disk-full'
import { type DriveClient, DriveError, DriveFailure } from '../google/drive-client'
import { type Logger, noopLogger } from '../logging/file-logger'
import { UserRepository } from '../repositories/user-repository'
import { asCandidate } from './drive-retention-service'
import type { DriveFolderService } from './drive-folder-service'
import type { GoogleAuthService } from './google-auth-service'
import type { PickedFileInfo, RestoreService } from './restore-service'
import { BACKUP_UNAVAILABLE_MESSAGE } from './manual-backup-service'

export const SETUP_DONE_MESSAGE =
  'Kurulum tamamlanmış. Yedekten geri dönmek için giriş yapıp Yedekleme sayfasını kullanın.'
export const DRIVE_UNREACHABLE_MESSAGE =
  'Google Drive’a ulaşılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.'
export const DRIVE_BACKUP_GONE_MESSAGE =
  'Bu yedek Drive’da artık yok. Listeyi yenileyip başka bir yedek seçin.'
export const DRIVE_DOWNLOAD_CORRUPT_MESSAGE =
  'İndirilen yedek Drive’daki sağlama toplamıyla tutmadı; dosya bozuk. Tekrar indirin veya başka bir yedek seçin.'
export const DOWNLOAD_DISK_FULL_MESSAGE =
  'Yedek indirilemedi: diskte yer yok. Yer açıp tekrar deneyin.'
export const DOWNLOAD_NO_ACCESS_MESSAGE =
  'Yedek indirilemedi: veri klasörüne yazılamıyor. Klasör izinlerini kontrol edip tekrar deneyin.'
export const SETUP_GOOGLE_NOT_CONNECTED_MESSAGE =
  'Google hesabı bağlı değil veya bağlantının süresi doldu. "Google ile bağlan" ile yeniden bağlanın.'
export const GOOGLE_UNAVAILABLE_SETUP_MESSAGE =
  'Google bağlantısı bu kurulumda kullanılamıyor. Yedeği "Dosyadan geri dön" ile seçin.'

/** İndirilen yedeklerin geçici klasörü (veri klasörünün altında); açılışta temizlenir. */
export const DOWNLOAD_DIR_NAME = 'Indirilenler'

export interface SetupRestoreDeps {
  /** Geri yükleme (S5-A3); yedekleme kurulamadıysa null. */
  restore: RestoreService | null
  google: GoogleAuthService
  /** Google yapılandırılmamışsa null. */
  drive: { client: DriveClient; folders: DriveFolderService } | null
  /** İndirilen dosyaların konduğu klasör. */
  downloadDir: string
  log?: Logger
}

/**
 * Kurulum sihirbazında "Yedekten geri dön" (S5-A6.1, FR-64). Oturum yoktur; her çağrı yalnızca
 * henüz kullanıcı yokken çalışır (kurulum tamamlandıysa reddedilir). Google girişi S5-A4'ün akışı,
 * doğrulama ve geri yükleme S5-A3'ün aynı kodudur; Drive'dan indirilen dosya, diskten seçilen dosya
 * gibi geri yükleme kaynağı olur.
 */
export class SetupRestoreService {
  private readonly users: UserRepository
  private readonly log: Logger

  constructor(
    db: Database.Database,
    private readonly deps: SetupRestoreDeps
  ) {
    this.users = new UserRepository(db)
    this.log = deps.log ?? noopLogger
  }

  googleStatus(): Promise<IpcResponse<'setup:google-status'>> {
    this.assertNoUser()
    return this.deps.google.getStatusUnchecked()
  }

  googleConnect(): Promise<IpcResponse<'setup:google-connect'>> {
    this.assertNoUser()
    return this.deps.google.connectUnchecked()
  }

  googleCancelConnect(): IpcResponse<'setup:google-cancel-connect'> {
    this.assertNoUser()
    return this.deps.google.cancelUnchecked()
  }

  /** "MHT Yedekleri"ndeki, uygulamanın yüklediği yedekler; en yeni üstte. Klasör oluşturulmaz. */
  async listDriveBackups(): Promise<IpcResponse<'setup:list-drive-backups'>> {
    this.assertNoUser()
    const drive = await this.connectedDrive()
    try {
      const folderId = await drive.folders.findFolder()
      if (!folderId) return { folderFound: false, items: [] }
      const items = (await drive.client.listFolderFiles(folderId))
        .map((file) => {
          const c = asCandidate(file)
          if (!c) return null
          const size = Number(file.size)
          return {
            fileId: file.id,
            fileName: file.name,
            sizeBytes: Number.isFinite(size) && size >= 0 ? size : null,
            kind: c.kind,
            createdAt: c.createdAt.toISOString()
          }
        })
        .filter((i) => i !== null)
        .sort(
          (a, b) => b.createdAt.localeCompare(a.createdAt) || b.fileName.localeCompare(a.fileName)
        )
      return { folderFound: true, items }
    } catch (err) {
      throw this.toAppError(err)
    }
  }

  /**
   * Yedeği indirir, SHA-256'sını Drive'a yüklenirken yazılan değerle karşılaştırır ve geri yükleme
   * kaynağı olarak kaydeder. Tutmazsa dosya silinir ve geri yükleme yapılmaz.
   */
  async downloadDriveBackup(
    request: IpcRequest<'setup:download-drive-backup'>
  ): Promise<IpcResponse<'setup:download-drive-backup'>> {
    this.assertNoUser()
    const restore = this.requireRestore()
    const drive = await this.connectedDrive()
    let file
    try {
      file = await drive.client.getUploadedFile(request.fileId)
    } catch (err) {
      throw this.toAppError(err)
    }
    const candidate = file ? asCandidate(file) : null
    if (!file || !candidate) throw AppError.notFound(DRIVE_BACKUP_GONE_MESSAGE)

    const target = join(this.deps.downloadDir, `drive-${randomBytes(8).toString('hex')}.db.gz`)
    const partial = `${target}.partial`
    try {
      mkdirSync(this.deps.downloadDir, { recursive: true })
      await drive.client.downloadFile(file.id, partial, Number(file.size) || 0)
      renameSync(partial, target)
    } catch (err) {
      rmSync(partial, { force: true })
      if (isLocalWriteError(err)) {
        this.log.warn('İndirilen yedek yazılamadı', { error: err })
        throw new AppError(
          AppErrorCode.BACKUP_FAILED,
          isDiskFullError(err) ? DOWNLOAD_DISK_FULL_MESSAGE : DOWNLOAD_NO_ACCESS_MESSAGE
        )
      }
      throw this.toAppError(err)
    }

    let info: PickedFileInfo
    try {
      const sha256 = await sha256File(target)
      if (sha256 !== candidate.sha256) {
        this.log.warn('Drive’dan indirilen yedeğin sağlama toplamı tutmadı')
        throw new AppError(AppErrorCode.BACKUP_INVALID, DRIVE_DOWNLOAD_CORRUPT_MESSAGE)
      }
      const sizeBytes = Number(file.size) || 0
      info = restore.registerDownloaded({
        path: target,
        fileName: file.name,
        sizeBytes,
        sha256,
        createdAt: candidate.createdAt.toISOString()
      })
    } catch (err) {
      rmSync(target, { force: true })
      throw err
    }
    this.log.info('Yedek Drive’dan indirildi')
    return info
  }

  pickRestoreFile(): Promise<IpcResponse<'setup:pick-restore-file'>> {
    this.assertNoUser()
    return this.requireRestore().pickFileUnchecked()
  }

  /** Seçilen/indirilen yedeği geri yükler (doğrulama, PRE_RESTORE, değiştirme, yeniden başlatma). */
  restore(request: IpcRequest<'setup:restore'>): Promise<IpcResponse<'setup:restore'>> {
    this.assertNoUser()
    return this.requireRestore().restoreUnchecked({ source: 'file', token: request.token }, null)
  }

  private assertNoUser(): void {
    if (this.users.hasUser()) throw AppError.businessRule(SETUP_DONE_MESSAGE)
  }

  private requireRestore(): RestoreService {
    if (!this.deps.restore) throw AppError.businessRule(BACKUP_UNAVAILABLE_MESSAGE)
    return this.deps.restore
  }

  private async connectedDrive(): Promise<{ client: DriveClient; folders: DriveFolderService }> {
    if (!this.deps.drive) throw AppError.businessRule(GOOGLE_UNAVAILABLE_SETUP_MESSAGE)
    const status = await this.deps.google.getStatusUnchecked()
    if (status.state !== 'connected') {
      throw new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, SETUP_GOOGLE_NOT_CONNECTED_MESSAGE)
    }
    return this.deps.drive
  }

  private toAppError(err: unknown): unknown {
    // Erişim belirteci alınamadı: kurulumda doğru yönlendirme "Google ile bağlan"dır.
    if (err instanceof AppError && err.code === AppErrorCode.GOOGLE_AUTH_FAILED) {
      return new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, SETUP_GOOGLE_NOT_CONNECTED_MESSAGE)
    }
    if (err instanceof AppError) return err
    if (err instanceof DriveError) {
      this.log.warn('Drive isteği başarısız', { code: err.reason })
      if (err.reason === DriveFailure.AUTH) {
        return new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, SETUP_GOOGLE_NOT_CONNECTED_MESSAGE)
      }
      if (err.status === 404) return AppError.notFound(DRIVE_BACKUP_GONE_MESSAGE)
      return AppError.businessRule(DRIVE_UNREACHABLE_MESSAGE)
    }
    return err
  }
}
