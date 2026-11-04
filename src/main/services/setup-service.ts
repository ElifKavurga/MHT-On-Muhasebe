import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { COMPANY_SETTING_KEYS } from '@shared/schemas/company'
import { AppError } from '../errors/app-error'
import { SettingRepository } from '../repositories/setting-repository'
import { type NewUser, UserRepository } from '../repositories/user-repository'
import { BCRYPT_COST, hashSecret } from '../security/password'
import { generateRecoveryCode, normalizeRecoveryCode } from '../security/recovery-code'

export interface SetupServiceOptions {
  /** Testlerde düşük maliyet kullanmak içindir; üretimde varsayılan `BCRYPT_COST`. */
  bcryptCost?: number
  generateRecoveryCode?: () => string
}

/**
 * Kurulum sihirbazı servisi. Oturum açılmadan önce çalıştığı için oturum denetimi yoktur;
 * bunun yerine yazma işlemleri yalnızca kurulum tamamlanmadan (kullanıcı yokken) kabul edilir.
 */
export class SetupService {
  private readonly users: UserRepository
  private readonly settings: SettingRepository
  private readonly bcryptCost: number
  private readonly generateRecoveryCode: () => string
  private readonly insertUserInTransaction: (user: NewUser) => void
  private readonly saveCompanyInTransaction: (
    info: IpcRequest<'setup:save-company-info'>
  ) => IpcResponse<'setup:save-company-info'>

  constructor(
    db: Database.Database,
    users = new UserRepository(db),
    settings = new SettingRepository(db),
    options: SetupServiceOptions = {}
  ) {
    this.users = users
    this.settings = settings
    this.bcryptCost = options.bcryptCost ?? BCRYPT_COST
    this.generateRecoveryCode = options.generateRecoveryCode ?? generateRecoveryCode
    // Kullanıcı yokluğu transaction içinde yeniden denetlenir: hash'leme sırasında başka bir
    // çağrı kullanıcı eklediyse ikinci kullanıcı oluşmaz.
    this.insertUserInTransaction = db.transaction((user: NewUser) => {
      this.assertNoUser()
      this.users.create(user)
    })
    // Tüm firma alanları tek transaction'da yazılır; biri başarısız olursa hiçbiri kaydedilmez.
    this.saveCompanyInTransaction = db.transaction(
      (info: IpcRequest<'setup:save-company-info'>) => {
        const fields = Object.keys(COMPANY_SETTING_KEYS) as (keyof typeof COMPANY_SETTING_KEYS)[]
        for (const field of fields) {
          this.settings.set(COMPANY_SETTING_KEYS[field], info[field])
        }
        return info
      }
    )
  }

  getStatus(): IpcResponse<'auth:check-setup-status'> {
    return { isSetupComplete: this.users.hasUser() }
  }

  /** Firma bilgilerini `Setting` tablosuna toplu yazar; varsa üzerine yazar (sihirbaz geri dönüşü). */
  saveCompanyInfo(
    info: IpcRequest<'setup:save-company-info'>
  ): IpcResponse<'setup:save-company-info'> {
    if (this.users.hasUser()) {
      throw AppError.businessRule(
        'Kurulum tamamlandı. Firma bilgilerini Ayarlar sayfasından değiştirin.'
      )
    }
    return this.saveCompanyInTransaction(info)
  }

  /**
   * İlk (ve tek) kullanıcıyı oluşturur; yalnızca henüz kullanıcı yokken çalışır.
   * Parola ve kurtarma kodu bcrypt ile hash'lenir, ham değerler saklanmaz. Ham kurtarma kodu
   * yalnızca bu çağrının sonucunda bir kez döner.
   */
  async createInitialUser(
    request: IpcRequest<'setup:create-initial-user'>
  ): Promise<IpcResponse<'setup:create-initial-user'>> {
    this.assertNoUser()
    const recoveryCode = this.generateRecoveryCode()
    const [passwordHash, recoveryCodeHash] = await Promise.all([
      hashSecret(request.password, this.bcryptCost),
      hashSecret(normalizeRecoveryCode(recoveryCode), this.bcryptCost)
    ])
    this.insertUserInTransaction({ username: request.username, passwordHash, recoveryCodeHash })
    return { username: request.username, recoveryCode }
  }

  private assertNoUser(): void {
    if (this.users.hasUser()) {
      throw AppError.businessRule('Kurulum zaten tamamlandı. Giriş ekranından devam edin.')
    }
  }
}
