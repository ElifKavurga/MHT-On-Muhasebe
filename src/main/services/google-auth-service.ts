import type Database from 'better-sqlite3'
import { AUDIT_ACTIONS } from '@shared/constants/audit-actions'
import { AppErrorCode } from '@shared/constants/error-codes'
import type { IpcResponse } from '@shared/ipc/contract'
import type { SessionStore } from '../auth/session-store'
import { AppError } from '../errors/app-error'
import { DRIVE_FILE_SCOPE, GMAIL_SEND_SCOPE, type GoogleConfig } from '../google/google-config'
import {
  type FetchLike,
  OAuthFailure,
  OAuthFlowError,
  buildAuthUrl,
  createPkce,
  createState,
  exchangeCode,
  refreshAccessToken,
  revokeToken,
  startLoopbackReceiver
} from '../google/oauth-flow'
import type { GoogleTokenStore, StoredGoogleCredentials } from '../google/token-store'
import { type Logger, noopLogger } from '../logging/file-logger'
import { AuditRecorder } from './audit-recorder'

/** Kullanıcının tarayıcıda girişi tamamlaması için tanınan süre. */
export const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000
/** Erişim belirtecinin süresi dolmadan bu kadar önce yenilenir. */
const REFRESH_MARGIN_MS = 60 * 1000

export const GOOGLE_DISABLED_MESSAGE =
  'Google bağlantısı bu kurulumda kapalı. Uygulama Drive olmadan tam çalışır.'
export const GOOGLE_BUSY_MESSAGE =
  'Google girişi zaten sürüyor. Tarayıcıdaki pencereyi tamamlayın veya vazgeçin.'
export const GOOGLE_STORAGE_UNAVAILABLE_MESSAGE =
  'Bu bilgisayarda güvenli saklama kullanılamıyor; Google bağlantısı kurulamaz. Yerel ve USB yedekleri çalışmaya devam eder.'
export const GOOGLE_NOT_CONNECTED_MESSAGE =
  'Google hesabı bağlı değil. Yedekleme sayfasından Google hesabını bağlayın.'
export const GOOGLE_RECONNECT_MESSAGE =
  'Google bağlantısının süresi doldu veya izin geri alındı. Yedekleme sayfasından yeniden bağlanın.'

export const GMAIL_NEEDS_CONNECTION_MESSAGE =
  'Önce Yedekleme sayfasından Google hesabını bağlayın, sonra e-posta izni verin.'
export const GMAIL_NOT_GRANTED_MESSAGE =
  'Gmail ile gönderme izni verilmedi. Yeniden deneyip izin ekranında e-posta gönderme kutusunu işaretleyin. Drive bağlantınız çalışmaya devam eder.'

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
    'Google Drive izni verilmedi. Bağlanırken Google Drive dosyalarına erişim iznini işaretleyin.',
  REFRESH_REVOKED: GOOGLE_RECONNECT_MESSAGE
}

export type GoogleConnectionState =
  'disabled' | 'unavailable' | 'disconnected' | 'connected' | 'reconnect-required'

export interface GoogleAuthDeps {
  /** Adresi kullanıcının sistem tarayıcısında açar (uygulama içinde uzak içerik yüklenmez). */
  openExternal: (url: string) => Promise<void>
  /** Yenileme belirtecinin şifreli olarak saklandığı yer. */
  store: GoogleTokenStore
  fetchImpl?: FetchLike
  timeoutMs?: number
  now?: () => number
  log?: Logger
  /** Bağlantı başarıyla kurulunca çağrılır (ör. Drive kuyruğunu başlatmak için). */
  onConnected?: () => void
}

/**
 * Google hesabı bağlantısı.
 * - S5-A4.2: loopback + PKCE ile sistem tarayıcısında giriş. İstemci sırrı Google şart koştuğu için
 *   gönderilir (gizli sayılmaz; bkz. google-config).
 * - S5-A4.3: yenileme belirteci `safeStorage` ile şifrelenip diskte tutulur; uygulama yeniden
 *   açılınca giriş istenmez. Erişim belirteci yalnızca bellektedir, süresi dolunca yenilenir.
 *   Google izni geri aldıysa kayıt silinir, durum "yeniden bağlanmak gerekiyor" olur.
 * Kod, belirteç ve e-posta günlüğe yazılmaz.
 */
export class GoogleAuthService {
  private readonly audit: AuditRecorder
  private readonly log: Logger
  private readonly now: () => number
  private pending: AbortController | null = null
  private credentials: StoredGoogleCredentials | null = null
  private reconnectRequired = false
  private access: { token: string; expiresAt: number } | null = null
  private refreshing: Promise<string> | null = null
  /** Güvenli saklama bu bilgisayarda kullanılabiliyor mu (açılışta bir kez sorulur). */
  private storageAvailable = false
  private readonly ready: Promise<void>

  constructor(
    db: Database.Database,
    private readonly session: SessionStore,
    private readonly config: GoogleConfig,
    private readonly deps: GoogleAuthDeps,
    audit = new AuditRecorder(db)
  ) {
    this.audit = audit
    this.log = deps.log ?? noopLogger
    this.now = deps.now ?? Date.now
    this.ready = this.initialize()
  }

  /** Açılışta kayıtlı bağlantıyı okur; hata uygulamayı durdurmaz. */
  private async initialize(): Promise<void> {
    try {
      this.storageAvailable = await this.deps.store.isAvailable()
      if (!this.config.enabled || !this.storageAvailable) return
      const loaded = await this.deps.store.load()
      if (loaded === 'unreadable') {
        this.reconnectRequired = true
        this.log.warn('Kayıtlı Google bağlantısı okunamadı; yeniden bağlanmak gerekiyor')
      } else if (loaded !== 'none') {
        this.credentials = loaded
      }
    } catch (err) {
      this.log.error('Kayıtlı Google bağlantısı okunamadı', { error: err })
    }
  }

  /** Açılıştaki okuma bitince çözülür. */
  whenReady(): Promise<void> {
    return this.ready
  }

  /** `whenReady` sonrasında anlamlıdır. */
  getState(): GoogleConnectionState {
    if (!this.config.enabled) return 'disabled'
    if (!this.storageAvailable) return 'unavailable'
    if (this.credentials) return 'connected'
    return this.reconnectRequired ? 'reconnect-required' : 'disconnected'
  }

  async getStatus(): Promise<IpcResponse<'google:get-status'>> {
    this.session.require()
    return this.getStatusUnchecked()
  }

  /** Oturumsuz durum; yalnızca kurulum sihirbazı (kullanıcı yokken) çağırır. */
  async getStatusUnchecked(): Promise<IpcResponse<'google:get-status'>> {
    await this.ready
    return {
      state: this.getState(),
      connectedAt: this.credentials?.connectedAt ?? null,
      mailAllowed: this.hasMailScope()
    }
  }

  async connect(): Promise<IpcResponse<'google:connect'>> {
    const user = this.session.require()
    return this.connectAs(user.userId)
  }

  /**
   * Bağlı hesaptan e-posta gönderme izni ister (S9-A2.2): aynı Google girişi, `drive.file` yanında
   * `gmail.send` ile yeniden açılır. Kullanıcı yalnızca Drive'ı onaylarsa bağlantı korunur.
   */
  async enableMail(): Promise<IpcResponse<'google:enable-mail'>> {
    const user = this.session.require()
    await this.ready
    if (this.config.enabled && this.storageAvailable && !this.credentials) {
      throw AppError.businessRule(GMAIL_NEEDS_CONNECTION_MESSAGE)
    }
    await this.connectAs(user.userId, true)
    if (!this.hasMailScope()) {
      throw new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, GMAIL_NOT_GRANTED_MESSAGE)
    }
    return { mailAllowed: true }
  }

  private hasMailScope(): boolean {
    return this.credentials?.scopes.includes(GMAIL_SEND_SCOPE) ?? false
  }

  /**
   * Oturumsuz bağlanma: kurulum sihirbazında "Yedekten geri dön" (kullanıcı yokken; denetim
   * çağıranda). Denetim kaydına kullanıcı yazılmaz.
   */
  connectUnchecked(): Promise<IpcResponse<'google:connect'>> {
    return this.connectAs(null)
  }

  private async connectAs(
    userId: number | null,
    withMail = false
  ): Promise<IpcResponse<'google:connect'>> {
    if (!this.config.enabled) throw AppError.businessRule(GOOGLE_DISABLED_MESSAGE)
    await this.ready
    if (!this.storageAvailable) throw AppError.businessRule(GOOGLE_STORAGE_UNAVAILABLE_MESSAGE)
    if (this.pending) throw AppError.businessRule(GOOGLE_BUSY_MESSAGE)
    const { clientId, clientSecret } = this.config
    // Daha önce verilmiş e-posta izni yeniden bağlanınca kaybolmasın.
    const scopes =
      withMail || this.hasMailScope()
        ? [...this.config.scopes, GMAIL_SEND_SCOPE]
        : this.config.scopes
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
        this.deps.fetchImpl,
        this.now
      )
      if (!tokens.scopes.includes(DRIVE_FILE_SCOPE)) {
        throw new OAuthFlowError(OAuthFailure.SCOPE_NOT_GRANTED)
      }
      // Kalıcı bağlantı için yenileme belirteci şarttır (`prompt=consent` ile her girişte verilir).
      if (!tokens.refreshToken) throw new OAuthFlowError(OAuthFailure.TOKEN_REJECTED)

      const credentials: StoredGoogleCredentials = {
        version: 1,
        refreshToken: tokens.refreshToken,
        scopes: tokens.scopes,
        connectedAt: new Date(this.now()).toISOString()
      }
      try {
        await this.deps.store.save(credentials)
      } catch (err) {
        this.log.error('Google bağlantısı kaydedilemedi', { error: err })
        throw AppError.businessRule(
          'Google bağlantısı bu bilgisayara kaydedilemedi. Veri klasörüne yazılabildiğini kontrol edip tekrar deneyin.'
        )
      }
      this.credentials = credentials
      this.reconnectRequired = false
      this.access = { token: tokens.accessToken, expiresAt: tokens.expiresAt }
      this.audit.recordAction({
        action: AUDIT_ACTIONS.GOOGLE_CONNECT,
        userId,
        entityType: 'Google',
        details: {
          kapsam: this.hasMailScope() ? 'drive.file, gmail.send' : 'drive.file'
        }
      })
      this.log.info('Google hesabı bağlandı')
      try {
        this.deps.onConnected?.()
      } catch (err) {
        this.log.error('Bağlantı sonrası işlem başarısız', { error: err })
      }
      return { status: 'connected', hasRefreshToken: true }
    } catch (err) {
      throw this.toAppError(err, 'Google girişi tamamlanamadı')
    } finally {
      this.pending = null
    }
  }

  /** Süren girişten vazgeçer; tarayıcıdaki sayfa kendiliğinden kapanmaz. */
  cancel(): IpcResponse<'google:cancel-connect'> {
    this.session.require()
    return this.cancelUnchecked()
  }

  cancelUnchecked(): IpcResponse<'google:cancel-connect'> {
    const pending = this.pending
    if (!pending) return { cancelled: false }
    pending.abort()
    return { cancelled: true }
  }

  /**
   * Bağlantıyı keser: izin Google'da iptal edilmeye çalışılır (internet yoksa atlanır), yerel kayıt
   * her durumda silinir. Drive'daki yedeklere dokunulmaz.
   */
  async disconnect(): Promise<IpcResponse<'google:disconnect'>> {
    const user = this.session.require()
    await this.ready
    if (this.pending) throw AppError.businessRule(GOOGLE_BUSY_MESSAGE)
    const credentials = this.credentials
    const hadConnection = credentials !== null || this.reconnectRequired
    const revokedAtGoogle = credentials
      ? await revokeToken(credentials.refreshToken, this.deps.fetchImpl)
      : false
    this.deps.store.clear()
    this.credentials = null
    this.access = null
    this.reconnectRequired = false
    if (hadConnection) {
      this.audit.recordAction({
        action: AUDIT_ACTIONS.GOOGLE_DISCONNECT,
        userId: user.userId,
        entityType: 'Google',
        details: { googleda_iptal: revokedAtGoogle }
      })
      this.log.info(
        revokedAtGoogle
          ? 'Google bağlantısı kesildi'
          : 'Google bağlantısı bu bilgisayardan kaldırıldı; Google tarafında iptal edilemedi'
      )
    }
    return { state: 'disconnected', revokedAtGoogle }
  }

  /**
   * Drive çağrıları için geçerli erişim belirteci. Arka plan yüklemesi de kullandığı için oturum
   * istemez. Süresi dolmak üzereyse yenilenir; aynı anda tek yenileme isteği gider.
   */
  async getAccessToken(): Promise<string> {
    if (!this.config.enabled) throw AppError.businessRule(GOOGLE_DISABLED_MESSAGE)
    await this.ready
    if (!this.credentials) {
      throw new AppError(
        AppErrorCode.GOOGLE_AUTH_FAILED,
        this.reconnectRequired ? GOOGLE_RECONNECT_MESSAGE : GOOGLE_NOT_CONNECTED_MESSAGE
      )
    }
    if (this.access && this.access.expiresAt - REFRESH_MARGIN_MS > this.now()) {
      return this.access.token
    }
    this.refreshing ??= this.refresh(this.credentials).finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  /** Drive erişim belirtecini reddettiyse (401) önbellekteki belirteci bırakır; sonraki çağrı yeniler. */
  invalidateAccessToken(): void {
    this.access = null
  }

  private async refresh(credentials: StoredGoogleCredentials): Promise<string> {
    if (!this.config.enabled) throw AppError.businessRule(GOOGLE_DISABLED_MESSAGE)
    try {
      const tokens = await refreshAccessToken(
        {
          clientId: this.config.clientId,
          clientSecret: this.config.clientSecret,
          refreshToken: credentials.refreshToken
        },
        this.deps.fetchImpl,
        this.now
      )
      this.access = { token: tokens.accessToken, expiresAt: tokens.expiresAt }
      // Google nadiren yeni yenileme belirteci verir; verirse eskisinin yerine saklanır.
      if (tokens.refreshToken && tokens.refreshToken !== credentials.refreshToken) {
        const updated = { ...credentials, refreshToken: tokens.refreshToken }
        await this.deps.store.save(updated)
        this.credentials = updated
      }
      return tokens.accessToken
    } catch (err) {
      if (err instanceof OAuthFlowError && err.reason === OAuthFailure.REFRESH_REVOKED) {
        this.deps.store.clear()
        this.credentials = null
        this.access = null
        this.reconnectRequired = true
      }
      throw this.toAppError(err, 'Google erişimi yenilenemedi')
    }
  }

  private toAppError(err: unknown, logMessage: string): unknown {
    if (err instanceof OAuthFlowError) {
      this.log.warn(logMessage, { code: err.reason })
      return new AppError(AppErrorCode.GOOGLE_AUTH_FAILED, FAILURE_MESSAGES[err.reason])
    }
    return err
  }
}
