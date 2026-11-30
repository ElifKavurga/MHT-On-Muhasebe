import { createHash, randomBytes } from 'node:crypto'
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
export const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'
const CALLBACK_PATH = '/oauth2callback'

/** Giriş akışının bilinen hata nedenleri; günlüğe yalnızca bu kod yazılır. */
export const OAuthFailure = {
  TIMEOUT: 'TIMEOUT',
  CANCELLED: 'CANCELLED',
  ACCESS_DENIED: 'ACCESS_DENIED',
  STATE_MISMATCH: 'STATE_MISMATCH',
  NETWORK: 'NETWORK',
  CLIENT_SECRET_REQUIRED: 'CLIENT_SECRET_REQUIRED',
  TOKEN_REJECTED: 'TOKEN_REJECTED',
  SCOPE_NOT_GRANTED: 'SCOPE_NOT_GRANTED',
  /** Yenileme belirteci geçersiz: izin geri alınmış, süresi dolmuş veya parola değişmiş. */
  REFRESH_REVOKED: 'REFRESH_REVOKED'
} as const
export type OAuthFailure = (typeof OAuthFailure)[keyof typeof OAuthFailure]

export class OAuthFlowError extends Error {
  constructor(readonly reason: OAuthFailure) {
    super(reason)
    this.name = 'OAuthFlowError'
  }
}

function base64Url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export interface Pkce {
  verifier: string
  challenge: string
}

/** RFC 7636: 32 rastgele bayttan 43 karakterlik doğrulayıcı ve S256 meydan okuması. */
export function createPkce(): Pkce {
  const verifier = base64Url(randomBytes(32))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

export function createState(): string {
  return randomBytes(16).toString('hex')
}

export interface AuthUrlParams {
  clientId: string
  redirectUri: string
  scopes: readonly string[]
  state: string
  codeChallenge: string
}

/** Sistem tarayıcısında açılacak Google giriş adresi. Yenileme belirteci için `offline` istenir. */
export function buildAuthUrl(params: AuthUrlParams): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT)
  url.search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: params.scopes.join(' '),
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent'
  }).toString()
  return url.toString()
}

const RESULT_PAGE = (title: string, body: string): string =>
  `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${title}</title>` +
  '<style>body{font-family:Segoe UI,Arial,sans-serif;background:#f6f4ee;color:#111d2e;' +
  'display:flex;align-items:center;justify-content:center;height:100vh;margin:0}' +
  'main{background:#fff;border-radius:12px;padding:32px 40px;max-width:420px}' +
  'h1{font-size:20px;margin:0 0 8px}p{margin:0;color:#45526b}</style></head>' +
  `<body><main><h1>${title}</h1><p>${body}</p></main></body></html>`

const PAGE_OK = RESULT_PAGE(
  'Bağlantı tamamlandı',
  'MHT Ön Muhasebe uygulamasına dönebilirsiniz. Bu sekmeyi kapatabilirsiniz.'
)
const PAGE_FAILED = RESULT_PAGE(
  'Bağlantı tamamlanamadı',
  'MHT Ön Muhasebe uygulamasına dönüp tekrar deneyin. Bu sekmeyi kapatabilirsiniz.'
)

export interface LoopbackReceiver {
  redirectUri: string
  /** Doğru `state` ile gelen yetki kodunu bekler; zaman aşımı, iptal veya ret durumunda hata fırlatır. */
  waitForCode(expectedState: string, timeoutMs: number, signal: AbortSignal): Promise<string>
  close(): void
}

/**
 * Yalnızca 127.0.0.1 üzerinde, işletim sisteminin verdiği boş portta geçici bir sunucu açar.
 * Yalnızca `/oauth2callback` isteği işlenir; diğer istekler 404 alır. İlk geçerli yanıttan sonra kapanır.
 */
export async function startLoopbackReceiver(): Promise<LoopbackReceiver> {
  let onRequest: ((req: IncomingMessage, res: ServerResponse) => void) | null = null
  const server: Server = createServer((req, res) => {
    if (onRequest) onRequest(req, res)
    else {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      resolve()
    })
  })
  const { port } = server.address() as AddressInfo
  const redirectUri = `http://127.0.0.1:${String(port)}${CALLBACK_PATH}`
  const close = (): void => {
    onRequest = null
    server.close()
    server.closeAllConnections()
  }

  return {
    redirectUri,
    close,
    waitForCode(expectedState, timeoutMs, signal) {
      return new Promise<string>((resolve, reject) => {
        const finish = (err: OAuthFlowError | null, code?: string): void => {
          clearTimeout(timer)
          signal.removeEventListener('abort', onAbort)
          onRequest = null
          if (err) reject(err)
          else resolve(code as string)
        }
        const onAbort = (): void => {
          finish(new OAuthFlowError(OAuthFailure.CANCELLED))
        }
        const timer = setTimeout(() => {
          finish(new OAuthFlowError(OAuthFailure.TIMEOUT))
        }, timeoutMs)
        if (signal.aborted) {
          onAbort()
          return
        }
        signal.addEventListener('abort', onAbort)

        onRequest = (req, res) => {
          const url = new URL(req.url ?? '/', redirectUri)
          if (req.method !== 'GET' || url.pathname !== CALLBACK_PATH) {
            res.writeHead(404)
            res.end()
            return
          }
          const params = url.searchParams
          const sendPage = (ok: boolean): void => {
            res.writeHead(ok ? 200 : 400, {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store'
            })
            res.end(ok ? PAGE_OK : PAGE_FAILED)
          }
          if (params.get('state') !== expectedState) {
            // Başka bir sekmeden veya eski bir denemeden gelen istek; akışı bozmadan reddedilir.
            sendPage(false)
            return
          }
          const error = params.get('error')
          const code = params.get('code')
          if (error || !code) {
            sendPage(false)
            finish(
              new OAuthFlowError(
                error === 'access_denied' ? OAuthFailure.ACCESS_DENIED : OAuthFailure.TOKEN_REJECTED
              )
            )
            return
          }
          sendPage(true)
          finish(null, code)
        }
      })
    }
  }
}

export interface OAuthTokens {
  accessToken: string
  /** Google yalnızca ilk onayda (veya `prompt=consent` ile) verir. */
  refreshToken: string | null
  /** Erişim belirtecinin geçerlilik sonu (ms, epoch). */
  expiresAt: number
  scopes: string[]
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

interface TokenResponse {
  access_token?: unknown
  refresh_token?: unknown
  expires_in?: unknown
  scope?: unknown
  error?: unknown
  error_description?: unknown
}

/** Belirteç uç noktasının yanıtını çözer; hata ayrıntısı (kişisel veri içerebilir) dışarı verilmez. */
export async function parseTokenResponse(
  res: Response,
  now: number,
  /** Yenileme isteğinde `invalid_grant`, iznin geri alındığı anlamına gelir. */
  isRefresh = false
): Promise<OAuthTokens> {
  let body: TokenResponse
  try {
    body = (await res.json()) as TokenResponse
  } catch {
    throw new OAuthFlowError(OAuthFailure.TOKEN_REJECTED)
  }
  if (!res.ok || typeof body.access_token !== 'string') {
    const description = typeof body.error_description === 'string' ? body.error_description : ''
    if (isRefresh && body.error === 'invalid_grant') {
      throw new OAuthFlowError(OAuthFailure.REFRESH_REVOKED)
    }
    throw new OAuthFlowError(
      /client_secret/i.test(description)
        ? OAuthFailure.CLIENT_SECRET_REQUIRED
        : OAuthFailure.TOKEN_REJECTED
    )
  }
  const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 3600
  return {
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
    expiresAt: now + expiresIn * 1000,
    scopes: typeof body.scope === 'string' ? body.scope.split(' ').filter(Boolean) : []
  }
}

export interface ExchangeParams {
  clientId: string
  /** Google Desktop istemcilerinde zorunlu (gizli sayılmaz); PKCE ile birlikte gönderilir. */
  clientSecret: string
  code: string
  codeVerifier: string
  redirectUri: string
}

/** Yetki kodunu belirtece çevirir: istemci kimliği + sırrı ve PKCE doğrulayıcısı. */
export async function exchangeCode(
  params: ExchangeParams,
  fetchImpl: FetchLike = fetch,
  now: () => number = Date.now
): Promise<OAuthTokens> {
  let res: Response
  try {
    res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: params.clientId,
        client_secret: params.clientSecret,
        code: params.code,
        code_verifier: params.codeVerifier,
        grant_type: 'authorization_code',
        redirect_uri: params.redirectUri
      }).toString()
    })
  } catch {
    throw new OAuthFlowError(OAuthFailure.NETWORK)
  }
  return parseTokenResponse(res, now())
}

export interface RefreshParams {
  clientId: string
  clientSecret: string
  refreshToken: string
}

/**
 * Yenileme belirteciyle yeni erişim belirteci alır. Google izni geri aldıysa `REFRESH_REVOKED`,
 * ağ yoksa `NETWORK` fırlatır. Yanıtta yeni yenileme belirteci genellikle olmaz (null döner).
 */
export async function refreshAccessToken(
  params: RefreshParams,
  fetchImpl: FetchLike = fetch,
  now: () => number = Date.now
): Promise<OAuthTokens> {
  let res: Response
  try {
    res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: params.clientId,
        client_secret: params.clientSecret,
        refresh_token: params.refreshToken,
        grant_type: 'refresh_token'
      }).toString()
    })
  } catch {
    throw new OAuthFlowError(OAuthFailure.NETWORK)
  }
  return parseTokenResponse(res, now(), true)
}

/**
 * Belirteci Google'da iptal eder (uygulamanın erişimi kullanıcının hesabından kaldırılır).
 * Ağ yoksa veya Google reddederse false döner; hata fırlatmaz (yerel kayıt yine silinir).
 */
export async function revokeToken(
  token: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs = 5000
): Promise<boolean> {
  try {
    const res = await fetchImpl(GOOGLE_REVOKE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(timeoutMs)
    })
    // 400 invalid_token: belirteç zaten geçersiz; kaldırılacak erişim kalmamıştır.
    return res.ok || res.status === 400
  } catch {
    return false
  }
}
