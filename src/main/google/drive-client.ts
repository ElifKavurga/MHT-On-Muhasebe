import type { FetchLike } from './oauth-flow'

export const DRIVE_API = 'https://www.googleapis.com/drive/v3'
export const FOLDER_MIME = 'application/vnd.google-apps.folder'

/** Drive çağrısının genel hata nedeni; günlüğe yalnızca bu yazılır. */
export const DriveFailure = {
  NETWORK: 'NETWORK',
  /** Erişim belirteci reddedildi (süresi dolmuş/iptal edilmiş). */
  AUTH: 'AUTH',
  /** Kota/hız sınırı (429, 403 rateLimitExceeded). */
  RATE_LIMIT: 'RATE_LIMIT',
  /** Drive'da yer yok (403 storageQuotaExceeded). */
  STORAGE_FULL: 'STORAGE_FULL',
  SERVER: 'SERVER',
  OTHER: 'OTHER'
} as const
export type DriveFailure = (typeof DriveFailure)[keyof typeof DriveFailure]

export class DriveError extends Error {
  constructor(
    readonly reason: DriveFailure,
    readonly status: number | null = null
  ) {
    super(reason)
    this.name = 'DriveError'
  }

  /** Daha sonra yeniden denemeye değer mi (ağ, hız sınırı, sunucu hatası). */
  get retryable(): boolean {
    return (
      this.reason === DriveFailure.NETWORK ||
      this.reason === DriveFailure.RATE_LIMIT ||
      this.reason === DriveFailure.SERVER
    )
  }
}

/** Drive çağrıları için erişim belirteci sağlayan taraf (GoogleAuthService). */
export interface DriveAuth {
  getAccessToken(): Promise<string>
  /** Belirteç reddedildiyse önbellekteki erişim belirtecini bırakır; sonraki çağrı yeniler. */
  invalidateAccessToken(): void
}

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  trashed: boolean
  createdTime: string
}

const FILE_FIELDS = 'id,name,mimeType,trashed,createdTime'

/** Drive arama sorgusunda tek tırnak ve ters bölü kaçırılır. */
export function quoteQuery(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

async function errorReason(res: Response): Promise<DriveFailure> {
  if (res.status === 401) return DriveFailure.AUTH
  if (res.status === 429) return DriveFailure.RATE_LIMIT
  if (res.status >= 500) return DriveFailure.SERVER
  if (res.status === 403) {
    const text = await res.text().catch(() => '')
    if (/storageQuotaExceeded/i.test(text)) return DriveFailure.STORAGE_FULL
    if (/rateLimitExceeded|userRateLimitExceeded/i.test(text)) return DriveFailure.RATE_LIMIT
  }
  return DriveFailure.OTHER
}

/**
 * Drive v3 REST çağrıları (yalnızca `drive.file` kapsamıyla: uygulama yalnızca kendi
 * oluşturduğu dosyaları görür). Erişim belirteci reddedilirse bir kez yenilenip tekrar denenir.
 */
export class DriveClient {
  constructor(
    private readonly auth: DriveAuth,
    private readonly fetchImpl: FetchLike = fetch
  ) {}

  /** Yetkili istek; 401'de belirteci bırakıp bir kez yeniden dener. */
  async request(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const token = await this.auth.getAccessToken()
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          Authorization: `Bearer ${token}`
        }
      })
    } catch {
      throw new DriveError(DriveFailure.NETWORK)
    }
    if (res.status === 401 && !retried) {
      this.auth.invalidateAccessToken()
      return this.request(url, init, true)
    }
    if (!res.ok) throw new DriveError(await errorReason(res), res.status)
    return res
  }

  /** Dosyanın bilgisi; yoksa (veya bu uygulama göremiyorsa) null. */
  async getFile(id: string): Promise<DriveFile | null> {
    try {
      const res = await this.request(
        `${DRIVE_API}/files/${encodeURIComponent(id)}?fields=${FILE_FIELDS}`
      )
      return (await res.json()) as DriveFile
    } catch (err) {
      if (err instanceof DriveError && err.status === 404) return null
      throw err
    }
  }

  /** Bu uygulamanın görebildiği, çöpte olmayan, verilen adlı klasörler (en eski önce). */
  async findFolders(name: string): Promise<DriveFile[]> {
    const q = `mimeType=${quoteQuery(FOLDER_MIME)} and name=${quoteQuery(name)} and trashed=false`
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      fields: `files(${FILE_FIELDS})`,
      orderBy: 'createdTime',
      pageSize: '100'
    })
    const res = await this.request(`${DRIVE_API}/files?${params.toString()}`)
    const body = (await res.json()) as { files?: DriveFile[] }
    return body.files ?? []
  }

  async createFolder(name: string): Promise<DriveFile> {
    const res = await this.request(`${DRIVE_API}/files?fields=${FILE_FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME })
    })
    return (await res.json()) as DriveFile
  }
}
