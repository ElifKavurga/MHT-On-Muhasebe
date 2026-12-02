import { readFile, stat } from 'node:fs/promises'
import { BackupKind } from '@shared/constants/backup'
import type { IpcResponse } from '@shared/ipc/contract'
import { assertTargetFolder, copyBackupToFolder } from '../backup/backup-copy'
import { AppError } from '../errors/app-error'
import type { BackupService } from '../services/backup-service'
import { buildLicenseRequestMailto } from './license-request'
import type { LicenseService } from './license-service'

/** Lisans dosyası küçüktür; bundan büyüğü lisans değildir. */
const MAX_LICENSE_FILE_BYTES = 64 * 1024

export interface LicenseActionsDeps {
  license: LicenseService
  /** Gerçek veritabanının yedek servisi; demo modunda null. */
  backups: BackupService | null
  /** Lisans dosyası seçtirir; vazgeçerse null. */
  chooseLicenseFile: () => Promise<string | null>
  /** Yedeğin kopyalanacağı klasörü seçtirir; vazgeçerse null. */
  chooseFolder: () => Promise<string | null>
  /** Sabit alıcılı mailto adresini kullanıcının e-posta programında açar. */
  openMail: (url: string) => Promise<void>
  /** Uygulama sürümü (e-posta taslağında yazılır). */
  appVersion: string
  /** Uygulamayı yeniden başlatır; `demo` açıkken demo bayrağıyla açılır. */
  restart: (options: { demo: boolean }) => void
}

/**
 * Kilitli ekranın eylemleri. Oturumsuz çalışır (kilitliyken giriş yapılamaz); bu yüzden her
 * eylem kendi durum koşulunu denetler ve gerçek veriyi yalnızca yedek olarak dışarı verir.
 */
export class LicenseActions {
  constructor(private readonly deps: LicenseActionsDeps) {}

  getStatus(): ReturnType<LicenseService['getStatus']> {
    return this.deps.license.getStatus()
  }

  async installText(text: string): Promise<IpcResponse<'license:install-text'>> {
    const { status, previousState } = await this.deps.license.install(text)
    const restarting = previousState === 'LOCKED' && status.state === 'LICENSED'
    if (restarting) this.deps.restart({ demo: false })
    return { cancelled: false, status, restarting }
  }

  async installFile(): Promise<IpcResponse<'license:install-file'>> {
    const file = await this.deps.chooseLicenseFile()
    if (!file) return { cancelled: true, status: null, restarting: false }
    let text: string
    try {
      if ((await stat(file)).size > MAX_LICENSE_FILE_BYTES) {
        throw AppError.businessRule(
          'Seçilen dosya bir lisans dosyasına benzemiyor. Lisans dosyasını seçin.'
        )
      }
      text = await readFile(file, 'utf8')
    } catch (err) {
      if (err instanceof AppError) throw err
      throw AppError.businessRule('Dosya okunamadı. Dosyayı yeniden seçin.')
    }
    return this.installText(text)
  }

  async startDemo(): Promise<IpcResponse<'license:start-demo'>> {
    const status = await this.deps.license.getStatus()
    if (status.state !== 'LOCKED' && status.state !== 'TRIAL') {
      throw AppError.businessRule('Demo yalnızca etkinleştirme ekranından açılır.')
    }
    this.deps.restart({ demo: true })
    return { restarting: true }
  }

  async exitDemo(): Promise<IpcResponse<'license:exit-demo'>> {
    if ((await this.deps.license.getStatus()).state !== 'DEMO') {
      throw AppError.businessRule('Demo açık değil.')
    }
    this.deps.restart({ demo: false })
    return { restarting: true }
  }

  /**
   * Lisans isteği: bilgisayar kimliği ve unvanla e-posta taslağını açar. Uygulama e-posta
   * göndermez; kullanıcı kendi programından gönderir. Demoda ve denetim kapalıyken anlamsızdır.
   */
  async requestLicense(companyTitle: string): Promise<IpcResponse<'license:request'>> {
    const status = await this.deps.license.getStatus()
    if (status.state === 'DEV' || status.state === 'DEMO') {
      throw AppError.businessRule('Lisans isteği bu kipte kullanılmaz.')
    }
    if (!status.machineId) {
      throw AppError.businessRule(
        'Bilgisayar kimliği okunamadı; lisans isteği hazırlanamadı. Uygulamayı yeniden açın.'
      )
    }
    const url = buildLicenseRequestMailto({
      machineId: status.machineId,
      companyTitle,
      appVersion: this.deps.appVersion
    })
    try {
      await this.deps.openMail(url)
    } catch {
      throw AppError.businessRule(
        'E-posta programı açılamadı. Bilgisayar kimliğini kopyalayıp mht.on.muhasebe@gmail.com adresine yazın.'
      )
    }
    return { opened: true }
  }

  /** Kilitliyken gerçek verinin yedeğini seçilen klasöre kopyalar; sağlama toplamı doğrulanır. */
  async saveBackup(): Promise<IpcResponse<'license:save-backup'>> {
    const status = await this.deps.license.getStatus()
    const backups = this.deps.backups
    if (status.state !== 'LOCKED' || !backups) {
      throw AppError.businessRule('Yedek kopyalama yalnızca etkinleştirme ekranında kullanılır.')
    }
    if (!status.hasData) {
      throw AppError.businessRule('Bu bilgisayarda yedeklenecek veri yok.')
    }
    const folder = await this.deps.chooseFolder()
    if (!folder) return { status: 'cancelled', fileName: null }
    await assertTargetFolder(folder)
    const record = await backups.createLocalBackup(BackupKind.MANUAL)
    const { record: saved, path } = backups.resolveLocalBackup(record.id)
    if (!saved.sha256) throw AppError.notFound('Yedeğin sağlama toplamı yok. Tekrar deneyin.')
    const copied = await copyBackupToFolder(path, folder, saved.sha256)
    return { status: 'saved', fileName: copied.fileName }
  }
}
