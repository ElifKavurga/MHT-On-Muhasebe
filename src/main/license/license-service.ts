import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { LicenseStatus } from '@shared/schemas/license'
import { AppError } from '../errors/app-error'
import { parseLicenseText, verifyLicense } from './license-format'
import type { TrialStore } from './trial'

export interface LicenseServiceOptions {
  /** false: geliştirme/test; lisans denetimi yapılmaz (durum DEV). */
  enforced: boolean
  /** Uygulama ayrı demo veritabanıyla açıldı. */
  demo: boolean
  appVersion: string
  publicKeyPem: string | null
  getMachineId: () => Promise<string>
  /** Doğrulanan lisansın saklandığı dosya (veri klasöründe). */
  licenseFile: string
  trial: Pick<TrialStore, 'evaluate'>
  /** Bu bilgisayarda gerçek veri (kurulum yapılmış kullanıcı) var mı. */
  hasData: () => boolean
  /** Kurulumda girilen firma unvanı (lisans isteğinde önerilir). */
  companyTitle?: () => string | null
}

const MACHINE_ID_PROBLEM =
  'Bilgisayar kimliği okunamadı. Uygulamayı kapatıp yeniden açın; sorun sürerse geliştiriciyle iletişime geçin.'

/**
 * Lisans durumunu hesaplar ve lisansı kaydeder. Durum her çağrıda yeniden değerlendirilir
 * (kayıtlı lisans dosyası, deneme süresi); kimlik bir kez okunup bellekte tutulur.
 */
export class LicenseService {
  private machineId: string | null | undefined

  constructor(private readonly options: LicenseServiceOptions) {}

  private async readMachineId(): Promise<string | null> {
    if (this.machineId === undefined) {
      try {
        this.machineId = await this.options.getMachineId()
      } catch {
        this.machineId = null
      }
    }
    return this.machineId
  }

  private async readInstalled(): Promise<string | null> {
    try {
      return await readFile(this.options.licenseFile, 'utf8')
    } catch {
      return null
    }
  }

  async getStatus(): Promise<LicenseStatus> {
    const { enforced, demo } = this.options
    const hasData = this.options.hasData()
    const base: LicenseStatus = {
      state: 'DEV',
      machineId: null,
      trialEndsAt: null,
      trialMsLeft: null,
      customer: null,
      licenseNo: null,
      problem: null,
      hasData,
      companyTitle: this.options.companyTitle?.() ?? null
    }
    if (!enforced) return base
    const machineId = await this.readMachineId()
    const known = { ...base, machineId }
    if (demo) return { ...known, state: 'DEMO' }

    let problem: string | null = machineId === null ? MACHINE_ID_PROBLEM : null
    const installed = await this.readInstalled()
    if (installed !== null && machineId !== null) {
      const check = verifyLicense(installed, {
        publicKeyPem: this.options.publicKeyPem,
        machineId,
        appVersion: this.options.appVersion
      })
      if (check.ok) {
        return {
          ...known,
          state: 'LICENSED',
          customer: check.license.musteri,
          licenseNo: check.license.lisansNo
        }
      }
      problem = `Kayıtlı lisans geçerli değil. ${check.message}`
    }

    const trial = await this.options.trial.evaluate()
    const trialInfo = {
      trialEndsAt: new Date(trial.endsAt).toISOString(),
      trialMsLeft: trial.msLeft
    }
    if (trial.clockTampered) {
      problem ??= 'Bilgisayarın saati geri alınmış görünüyor. Saati düzeltin ya da lisans yükleyin.'
    }
    return { ...known, ...trialInfo, state: trial.expired ? 'LOCKED' : 'TRIAL', problem }
  }

  /**
   * Lisans metnini doğrular ve kaydeder. Geçersizse nedenini söyleyen `AppError` fırlatır;
   * mevcut kayıt bozulmaz. Önceki durum döner (kilitliyken etkinleştirme yeniden başlatma ister).
   */
  async install(text: string): Promise<{ status: LicenseStatus; previousState: string }> {
    const before = await this.getStatus()
    if (!this.options.enforced) {
      throw AppError.businessRule('Bu sürümde lisans denetimi kapalı; lisans gerekmez.')
    }
    if (before.machineId === null) throw AppError.businessRule(MACHINE_ID_PROBLEM)
    const license = parseLicenseText(text)
    const check = verifyLicense(text, {
      publicKeyPem: this.options.publicKeyPem,
      machineId: before.machineId,
      appVersion: this.options.appVersion
    })
    if (!check.ok || !license) {
      throw AppError.businessRule(check.ok ? 'Lisans dosyası okunamadı.' : check.message)
    }
    await mkdir(dirname(this.options.licenseFile), { recursive: true })
    const temp = `${this.options.licenseFile}.tmp`
    await writeFile(temp, JSON.stringify(license, null, 2), 'utf8')
    await rename(temp, this.options.licenseFile)
    return { status: await this.getStatus(), previousState: before.state }
  }
}
