import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { DRIVE_FILE_SCOPE, type GoogleConfig } from '../google/google-config'
import {
  type FetchLike,
  OAuthFailure,
  OAuthFlowError,
  type OAuthTokens,
  buildAuthUrl,
  createPkce,
  createState,
  exchangeCode,
  startLoopbackReceiver
} from '../google/oauth-flow'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from './audit-recorder'

/** Kullanıcının tarayıcıda girişi tamamlaması için tanınan süre. */
export const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000

export const GOOGLE_DISABLED_MESSAGE =
  'Google bağlantısı bu kurulumda kapalı. Uygulama Drive olmadan tam çalışır.'
export const GOOGLE_BUSY_MESSAGE =
  'Google girişi zaten sürüyor. Tarayıcıdaki pencereyi tamamlayın veya vazgeçin.'

const FAILURE_MESSAGES: Record<OAuthFailure, string> = {
  TIMEOUT: 'Google girişi zaman aşımına uğradı. Tekrar deneyin.',
  CANCELLED: 'Google girişinden vazgeçildi.',
  ACCESS_DENIED:
    'Google hesabına erişim izni verilmedi. Bağlanmak için izin ekranında devam etmeyi seçin.',
  STATE_MISMATCH: 'Google girişi doğrulanamadı. Tekrar deneyin.',
  NETWORK: 'Google’a ulaşılamadı. İnternet bağlantısını kontrol edip tekrar deneyin.',
  CLIENT_SECRET_REQUIRED:
    'Google girişi tamamlanamadı: Google bu kurulum için istemci sırrı istiyor. Geliştiriciye bildirin.',
  TOKEN_REJECTED: 'Google girişi tamamlanamadı. Tekrar deneyin.',
  SCOPE_NOT_GRANTED:
    'Google Drive izni verilmedi. Bağlanırken Google Drive dosyalarına erişim iznini işaretleyin.'
}

export interface GoogleAuthDeps {
  /** Adresi kullanıcının sistem tarayıcısında açar (uygulama içinde uzak içerik yüklenmez). */
  openExternal: (url: string) => Promise<void>
  fetchImpl?: FetchLike
  timeoutMs?: number
  log?: Logger
}

/**
 * Google hesabı bağlantısı (S5-A4.2): loopback + PKCE ile sistem tarayıcısında giriş.
 * İstemci sırrı Google şart koştuğu için gönderilir (gizli sayılmaz; bkz. google-config). Belirteçler bu adımda yalnızca bellekte tutulur; kalıcı ve şifreli
 * saklama S5-A4.3'te gelir. Kod, belirteç ve e-posta günlüğe yazılmaz.
 */
export class GoogleAuthService {
  private readonly audit: AuditRecorder
  private readonly log: Logger
  private pending: AbortController | null = null
  private tokens: OAuthTokens | null = null

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly config: GoogleConfig,
    private readonly deps: GoogleAuthDeps,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
    this.log = deps.log ?? noopLogger
  }

  /** Bellekte geçerli bağlantı var mı (S5-A4.3'e kadar uygulama kapanınca kaybolur). */
  isConnected(): boolean {
    return this.tokens !== null
  }

  async connect(): Promise<IpcResponse<'google:connect'>> {
    const user = this.session.require()
    if (!this.config.enabled) throw AppError.businessRule(GOOGLE_DISABLED_MESSAGE)
    if (this.pending) throw AppError.businessRule(GOOGLE_BUSY_MESSAGE)
    const { clientId, clientSecret, scopes } = this.config
    const abort = new AbortController()
    this.pending = abort
    try {
      const receiver = await startLoopbackReceiver()
      let code: string
      const pkce = createPkce()
      try {
        const state = createState()
        const url = buildAuthUrl({
          clientId,
          redirectUri: receiver.redirectUri,
          scopes,
          state,
          codeChallenge: pkce.challenge
        })
        const waiting = receiver.waitForCode(
          state,
          this.deps.timeoutMs ?? SIGN_IN_TIMEOUT_MS,
          abort.signal
        )
        // Tarayıcı açılırken yanıt gelebilir; sonucu aşağıda beklenir, burada yakalanmamış sayılmasın.
        waiting.catch(() => undefined)
        try {
          await this.deps.openExternal(url)
        } catch {
          abort.abort()
          await waiting.catch(() => undefined)
          throw AppError.businessRule(
            'Tarayıcı açılamadı. Varsayılan tarayıcının ayarlı olduğunu kontrol edip tekrar deneyin.'
          )
        }
        code = await waiting
      } finally {
        receiver.close()
      }

      const tokens = await exchangeCode(
        {
          clientId,
          clientSecret,
          code,
          codeVerifier: pkce.verifier,
          redirectUri: receiver.redirectUri
        },
        this.deps.fetchImpl
      )
      if (!tokens.scopes.includes(DRIVE_FILE_SCOPE)) {
        throw new OAuthFlowError(OAuthFailure.SCOPE_NOT_GRANTED)
      }
      this.tokens = tokens
      this.audit.recordAction({
        action: AUDIT_ACTIONS.GOOGLE_CONNECT,
        userId: user.userId,
        entityType: 'Google',
        details: { kapsam: 'drive.file', yenileme: tokens.refreshToken !== null }
      })
      this.log.info('Google hesabı bağlandı')
      return { status: 'connected', hasRefreshToken: tokens.refreshToken !== null }
    } catch (err) {
      if (err instanceof OAuthFlowError) {
        this.log.warn('Google girişi tamamlanamadı', { code: err.reason })
        throw new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, FAILURE_MESSAGES[err.reason])
      }
      throw err
    } finally {
      this.pending = null
    }
  }

  /** Süren girişten vazgeçer; tarayıcıdaki sayfa kendiliğinden kapanmaz. */
  cancel(): IpcResponse<'google:cancel-connect'> {
    this.session.require()
    const pending = this.pending
    if (!pending) return { cancelled: false }
    pending.abort()
    return { cancelled: true }
  }
}
