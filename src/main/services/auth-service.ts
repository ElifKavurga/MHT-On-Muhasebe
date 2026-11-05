import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { type UserCredentials, UserRepository } from '../repositories/user-repository'
import { hashSecret, verifySecret } from '../security/password'
import { generateRecoveryCode, normalizeRecoveryCode } from '../security/recovery-code'
import { AuditRecorder } from './audit-recorder'

export interface AuthServiceOptions {
  logger?: Logger
  /** Testlerde düşük maliyet için; üretimde varsayılan bcrypt maliyeti kullanılır. */
  bcryptCost?: number
  generateRecoveryCode?: () => string
  audit?: AuditRecorder
}

/**
 * Giriş, oturum durumu ve çıkış. Kullanıcı adı ve parola günlüğe yazılmaz; günlükte yalnızca
 * "oturum açıldı / kapatıldı / giriş başarısız" olayları bulunur.
 */
export class AuthService {
  private readonly users: UserRepository
  private readonly log: Logger
  private dummyHash: Promise<string> | null = null
  private readonly bcryptCost: number | undefined
  private readonly newRecoveryCode: () => string
  private readonly audit: AuditRecorder
  private readonly db: Database.Database

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    users = new UserRepository(db),
    options: AuthServiceOptions = {}
  ) {
    this.users = users
    this.db = db
    this.audit = options.audit ?? new AuditRecorder(db)
    this.log = options.logger ?? noopLogger
    this.bcryptCost = options.bcryptCost
    this.newRecoveryCode = options.generateRecoveryCode ?? generateRecoveryCode
  }

  async login(request: IpcRequest<'auth:login'>): Promise<IpcResponse<'auth:login'>> {
    const user = this.users.findByUsername(request.username)
    // Kullanıcı yoksa da bir bcrypt karşılaştırması yapılır; yanıt süresi kullanıcı adının
    // var olup olmadığını ele vermesin.
    const hash = user?.passwordHash ?? (await this.getDummyHash())
    const matches = await verifySecret(request.password, hash)
    if (!user || !matches) {
      this.log.warn('Giriş başarısız', { code: 'LOGIN_FAILED' })
      throw AppError.unauthorized(
        'Kullanıcı adı veya parola hatalı. Bilgileri kontrol edip tekrar deneyin.'
      )
    }
    const session = this.session.start(user.id, user.username)
    this.recordSafely(user.id, AUDIT_ACTIONS.LOGIN, 'Oturum açıldı')
    this.log.info('Oturum açıldı')
    return { username: session.username, startedAt: session.startedAt }
  }

  /**
   * Oturumsuz parola sıfırlama: kurtarma kodu doğrulanırsa parola değişir ve kullanılan kod
   * geçersiz kılınır (tek kullanımlık); yenisi giriş sonrası Ayarlar > Güvenlik'ten üretilir.
   * Kod veya parola günlüğe yazılmaz.
   */
  async resetPasswordWithRecoveryCode(
    request: IpcRequest<'auth:reset-password-with-recovery-code'>
  ): Promise<IpcResponse<'auth:reset-password-with-recovery-code'>> {
    const target = this.users.findRecoveryTarget()
    // Kod tanımlı değilse de karşılaştırma yapılır; yanıt süresi durumu ele vermesin.
    const hash = target?.recoveryCodeHash ?? (await this.getDummyHash())
    const matches = await verifySecret(normalizeRecoveryCode(request.recoveryCode), hash)
    if (!target || !target.recoveryCodeHash || !matches) {
      this.log.warn('Parola sıfırlama başarısız', { code: 'RECOVERY_CODE_INVALID' })
      throw AppError.validation('Kurtarma kodu hatalı.', {
        recoveryCode: ['Kurtarma kodu hatalı. Kodu kontrol edip yeniden girin.']
      })
    }
    const passwordHash = await hashSecret(request.newPassword, this.bcryptCost)
    // Parola güncelleme ve denetim kaydı tek transaction'da yazılır.
    this.db.transaction(() => {
      this.users.resetPasswordAndClearRecovery(target.id, passwordHash)
      this.record(target.id, AUDIT_ACTIONS.PASSWORD_RESET, 'Kurtarma koduyla sıfırlandı')
    })()
    this.session.end()
    this.log.info('Parola kurtarma koduyla sıfırlandı')
    return null
  }

  /**
   * Parolayı değiştirir: mevcut parola doğrulanır, yenisi bcrypt ile hash'lenir. Ham parolalar
   * günlüğe yazılmaz. Mevcut parola yanlışsa alan hatası döner.
   */
  async changePassword(
    request: IpcRequest<'auth:change-password'>
  ): Promise<IpcResponse<'auth:change-password'>> {
    const user = await this.verifyCurrentPassword(request.currentPassword)
    if (request.currentPassword === request.newPassword) {
      throw AppError.validation('Yeni parola mevcut parolayla aynı olmamalı.', {
        newPassword: ['Yeni parola mevcut parolayla aynı olmamalı']
      })
    }
    const hash = await hashSecret(request.newPassword, this.bcryptCost)
    this.db.transaction(() => {
      this.users.updatePasswordHash(user.id, hash)
      this.record(user.id, AUDIT_ACTIONS.PASSWORD_CHANGE, 'Parola değiştirildi')
    })()
    this.log.info('Parola değiştirildi')
    return null
  }

  /**
   * Yeni kurtarma kodu üretir; mevcut parola istenir. Eski kod geçersiz olur. Ham kod yalnızca
   * bu yanıtta bir kez döner, saklanmaz ve sonradan okunamaz (yalnızca hash'i tutulur).
   */
  async regenerateRecoveryCode(
    request: IpcRequest<'auth:regenerate-recovery-code'>
  ): Promise<IpcResponse<'auth:regenerate-recovery-code'>> {
    const user = await this.verifyCurrentPassword(request.currentPassword)
    const recoveryCode = this.newRecoveryCode()
    const hash = await hashSecret(normalizeRecoveryCode(recoveryCode), this.bcryptCost)
    this.db.transaction(() => {
      this.users.updateRecoveryCodeHash(user.id, hash)
      this.record(user.id, AUDIT_ACTIONS.RECOVERY_CODE_REGENERATE, 'Kurtarma kodu yenilendi')
    })()
    this.log.info('Kurtarma kodu yenilendi')
    return { recoveryCode }
  }

  /** Oturumdaki kullanıcının mevcut parolasını doğrular; yanlışsa alan hatası fırlatır. */
  private async verifyCurrentPassword(currentPassword: string): Promise<UserCredentials> {
    const session = this.session.require()
    const user = this.users.findByUsername(session.username)
    if (!user) throw AppError.unauthorized()
    if (!(await verifySecret(currentPassword, user.passwordHash))) {
      this.log.warn('Mevcut parola doğrulanamadı', { code: 'CURRENT_PASSWORD_MISMATCH' })
      throw AppError.validation('Mevcut parola hatalı.', {
        currentPassword: ['Mevcut parola hatalı.']
      })
    }
    return user
  }

  getStatus(): IpcResponse<'auth:get-status'> {
    const session = this.session.current()
    return {
      session: session ? { username: session.username, startedAt: session.startedAt } : null
    }
  }

  logout(): IpcResponse<'auth:logout'> {
    const userId = this.session.current()?.userId
    if (this.session.end()) {
      if (userId !== undefined) this.recordSafely(userId, AUDIT_ACTIONS.LOGOUT, 'Oturum kapatıldı')
      this.log.info('Oturum kapatıldı')
    }
    return null
  }

  /** Kullanıcıya bağlı güvenlik olayı kaydı (User kaydına bağlanır). */
  private record(userId: number, action: string, details: string): void {
    this.audit.recordAction({
      userId,
      action,
      entityType: 'User',
      entityId: userId,
      details
    })
  }

  /**
   * Oturum olaylarında (giriş/çıkış) kayıt hatası işlemi engellemez; yalnızca günlüğe düşer.
   * Parola işlemlerinde kayıt aynı transaction'dadır, hata tümünü geri alır.
   */
  private recordSafely(userId: number, action: string, details: string): void {
    try {
      this.record(userId, action, details)
    } catch {
      this.log.error('Denetim kaydı yazılamadı', { code: 'AUDIT_WRITE_FAILED' })
    }
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashSecret('zamanlama-dengeleme')
    return this.dummyHash
  }
}
