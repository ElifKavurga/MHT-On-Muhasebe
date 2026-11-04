import { AppError } from '../errors/app-error'

export interface Session {
  readonly userId: number
  readonly username: string
  /** UTC ISO 8601 */
  readonly startedAt: string
}

/**
 * Bellek içi oturum: uygulama tek kullanıcılı ve tek pencerelidir, bu yüzden tek bir etkin
 * oturum tutulur. Oturum diske yazılmaz; uygulama kapanınca biter.
 */
export class SessionStore {
  private active: Session | null = null

  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Yeni oturum başlatır; varsa öncekinin yerine geçer. */
  start(userId: number, username: string): Session {
    this.active = Object.freeze({ userId, username, startedAt: this.now().toISOString() })
    return this.active
  }

  current(): Session | null {
    return this.active
  }

  /** Oturumu sonlandırır; oturum varsa `true` döner. */
  end(): boolean {
    const hadSession = this.active !== null
    this.active = null
    return hadSession
  }

  /** Servislerin oturum denetimi için: oturum yoksa `UNAUTHORIZED` fırlatır. */
  require(): Session {
    if (!this.active) throw AppError.unauthorized()
    return this.active
  }
}
