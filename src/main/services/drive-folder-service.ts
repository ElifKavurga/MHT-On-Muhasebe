import type Database from 'better-sqlite3'
import { type DriveClient, FOLDER_MIME } from '../google/drive-client'
import { type Logger, noopLogger } from '../logging/file-logger'
import { SettingRepository } from '../repositories/setting-repository'

/** Drive'daki yedek klasörünün adı (SRS: "MHT Yedekleri"). */
export const DRIVE_FOLDER_NAME = 'MHT Yedekleri'
/** Klasörün Drive kimliği (gizli değil); her seferinde aramamak için saklanır. */
export const DRIVE_FOLDER_ID_KEY = 'google.drive_folder_id'

/**
 * Drive'da yedeklerin konduğu "MHT Yedekleri" klasörünü bulur veya oluşturur (S5-A5.1).
 * `drive.file` kapsamıyla uygulama yalnızca kendi oluşturduğu klasörleri görür:
 * 1) kayıtlı kimlik hâlâ geçerli bir klasörse o kullanılır;
 * 2) kullanıcı klasörü silmiş/çöpe atmışsa ya da başka hesap bağlandıysa ad ile aranır;
 *    birden fazla bulunursa en eskisi seçilir (diğerlerine dokunulmaz);
 * 3) hiç yoksa yenisi oluşturulur.
 * Aynı anda tek arama/oluşturma yapılır (çift klasör oluşmasın).
 */
export class DriveFolderService {
  private readonly settings: SettingRepository
  private pending: Promise<string> | null = null

  constructor(
    db: Database.Database,
    private readonly drive: DriveClient,
    private readonly log: Logger = noopLogger,
    /** Kimlik yazması veri değişikliği sayılmasın (bkz. `BackupScheduler.excludeFromChanges`). */
    private readonly bookkeeping: <T>(fn: () => T) => T = (fn) => fn()
  ) {
    this.settings = new SettingRepository(db)
  }

  ensureFolder(): Promise<string> {
    this.pending ??= this.resolve().finally(() => {
      this.pending = null
    })
    return this.pending
  }

  /**
   * Klasörü yalnızca bulur, oluşturmaz (kurulumda yedek listesi için): kayıtlı kimlik geçerliyse o,
   * değilse ad ile en eskisi; hiç yoksa null.
   */
  async findFolder(): Promise<string | null> {
    const storedId = this.settings.get(DRIVE_FOLDER_ID_KEY)
    if (storedId) {
      const file = await this.drive.getFile(storedId)
      if (file && !file.trashed && file.mimeType === FOLDER_MIME) return file.id
    }
    const oldest = (await this.drive.findFolders(DRIVE_FOLDER_NAME))[0]
    if (!oldest) return null
    this.bookkeeping(() => {
      this.settings.set(DRIVE_FOLDER_ID_KEY, oldest.id)
    })
    return oldest.id
  }

  /** Bağlantı kesilince veya başka hesap bağlanınca kayıtlı kimlik unutulur. */
  forget(): void {
    this.bookkeeping(() => {
      this.settings.set(DRIVE_FOLDER_ID_KEY, '')
    })
  }

  private async resolve(): Promise<string> {
    const storedId = this.settings.get(DRIVE_FOLDER_ID_KEY)
    if (storedId) {
      const file = await this.drive.getFile(storedId)
      if (file && !file.trashed && file.mimeType === FOLDER_MIME) return file.id
      this.log.info('Kayıtlı Drive yedek klasörü bulunamadı; yeniden aranıyor')
    }

    const found = await this.drive.findFolders(DRIVE_FOLDER_NAME)
    const oldest = found[0]
    if (oldest) {
      if (found.length > 1) {
        this.log.warn(
          `Drive'da aynı adlı ${String(found.length)} yedek klasörü var; en eskisi kullanılıyor`
        )
      }
      this.bookkeeping(() => {
        this.settings.set(DRIVE_FOLDER_ID_KEY, oldest.id)
      })
      return oldest.id
    }

    const created = await this.drive.createFolder(DRIVE_FOLDER_NAME)
    this.bookkeeping(() => {
      this.settings.set(DRIVE_FOLDER_ID_KEY, created.id)
    })
    this.log.info('Drive yedek klasörü oluşturuldu')
    return created.id
  }
}
