import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { BackupLogRecord } from '@shared/constants/backup'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { sha256File } from '../backup/backup-engine'
import {
  RestoreRejectedError,
  type VerifiedBackup,
  verifyBackupFile
} from '../backup/backup-verify'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { BackupLogRepository } from '../repositories/backup-log-repository'
import type { BackupService } from './backup-service'
import { BACKUP_UNAVAILABLE_MESSAGE } from './manual-backup-service'

/** Kullanıcıya geri yüklenecek dosyayı seçtirir; vazgeçerse null. Pencere main süreçte açılır. */
export type ChooseFile = () => Promise<string | null>

/** Uygulamanın ürettiği adlar değişmiş olabilir (kullanıcı yeniden adlandırmış); yalnızca uzantı aranır. */
const RESTORE_FILE_PATTERN = /\.db\.gz$/i

export const RESTORE_NOT_READY_MESSAGE =
  'Yedek bütünlük kontrolünden geçti. Verinin değiştirilmesi henüz etkin değil; bir sonraki adımda açılacak.'

export interface RestoreServiceOptions {
  /** Uygulamanın bildiği en yüksek migration sürümü. */
  appSchemaVersion: number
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
}

/**
 * Geri yükleme kaynağının seçimi ve doğrulanması (S5-A3.1). Diskten seçilen dosyanın yolu
 * arayüze gönderilmez; arayüz yalnızca rastgele bir kimlik (token) alır ve onayda onu geri yollar.
 * Bütünlük kontrolü (S5-A3.2) ve veri değiştirme (S5-A3.3) sonraki adımlarda eklenecek.
 */
export class RestoreService {
  private readonly repo: BackupLogRepository
  /** Tek kullanıcılı uygulamada aynı anda tek seçili dosya yeterlidir; yeni seçim eskisini geçersiz kılar. */
  private picked: PickedFile | null = null
  private readonly log: Logger

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly backups: BackupService | null,
    private readonly chooseFile: ChooseFile,
    private readonly options: RestoreServiceOptions,
    repo = new BackupLogRepository(db)
  ) {
    this.repo = repo
    this.log = options.log ?? noopLogger
  }

  async pickFile(): Promise<IpcResponse<'backup:pick-restore-file'>> {
    this.session.require()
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
    const token = randomBytes(16).toString('hex')
    this.picked = { token, path, fileName, sizeBytes, sha256, record }
    return {
      status: 'picked',
      token,
      fileName,
      sizeBytes,
      modifiedAt,
      checksumKnown: record !== null
    }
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

  /** Geri yükleme isteği. Bu adımda yalnızca kaynak doğrulanır; asıl işlem S5-A3.2–A3.3'te gelir. */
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
        workDir: this.backups.backupDir
      })
    } catch (err) {
      if (err instanceof RestoreRejectedError) {
        this.log.warn('Geri yüklenecek yedek reddedildi', { code: err.reason })
      }
      throw err
    }
  }

  /** Geri yükleme isteği. Bu adımda yedek doğrulanır; verinin değiştirilmesi S5-A3.3'te gelir. */
  async restore(request: IpcRequest<'backup:restore'>): Promise<IpcResponse<'backup:restore'>> {
    this.session.require()
    const verified = await this.verify(request)
    verified.discard()
    throw AppError.businessRule(RESTORE_NOT_READY_MESSAGE)
  }
}
