import type Database from 'better-sqlite3'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { type Logger, noopLogger } from '../logging/file-logger'
import { UserRepository } from '../repositories/user-repository'
import { hashSecret, verifySecret } from '../security/password'

export interface AuthServiceOptions {
  logger?: Logger
}

/**
 * Giriş, oturum durumu ve çıkış. Kullanıcı adı ve parola günlüğe yazılmaz; günlükte yalnızca
 * "oturum açıldı / kapatıldı / giriş başarısız" olayları bulunur.
 */
export class AuthService {
  private readonly users: UserRepository
  private readonly log: Logger
  private dummyHash: Promise<string> | null = null

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    users = new UserRepository(db),
    options: AuthServiceOptions = {}
  ) {
    this.users = users
    this.log = options.logger ?? noopLogger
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
    this.log.info('Oturum açıldı')
    return { username: session.username, startedAt: session.startedAt }
  }

  getStatus(): IpcResponse<'auth:get-status'> {
    const session = this.session.current()
    return {
      session: session ? { username: session.username, startedAt: session.startedAt } : null
    }
  }

  logout(): IpcResponse<'auth:logout'> {
    if (this.session.end()) this.log.info('Oturum kapatıldı')
    return null
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashSecret('zamanlama-dengeleme')
    return this.dummyHash
  }
}
