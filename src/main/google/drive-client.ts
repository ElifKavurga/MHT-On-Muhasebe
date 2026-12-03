import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { isLocalWriteError } from '../errors/disk-full'
import type { FetchLike } from './oauth-flow'

export const DRIVE_API = 'https://www.googleapis.com/drive/v3'
export const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3'
export const FOLDER_MIME = 'application/vnd.google-apps.folder'

/** İstek zaman aşımları: üst veri istekleri sabit, dosya gönderimi boyuta göre uzar. */
export interface DriveTimeouts {
  requestMs: number
  uploadMinMs: number
  /** Gönderimde beklenen en düşük hız (bayt/ms); 50 = yaklaşık 50 KB/sn. */
  uploadBytesPerMs: number
}

export const DEFAULT_DRIVE_TIMEOUTS: DriveTimeouts = {
  requestMs: 60 * 1000,
  uploadMinMs: 2 * 60 * 1000,
  uploadBytesPerMs: 50
}

export function uploadTimeoutMs(bytes: number, t: DriveTimeouts = DEFAULT_DRIVE_TIMEOUTS): number {
  return Math.max(t.uploadMinMs, Math.ceil(bytes / t.uploadBytesPerMs))
}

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
const UPLOAD_FIELDS = 'id,name,size,md5Checksum,appProperties'

/** Yüklenen (veya önceden yüklenmiş) yedek dosyasının Drive'daki bilgisi. */
export interface DriveUploadedFile {
  id: string
  name: string
  /** Drive bayt sayısını metin olarak döndürür. */
  size?: string
  md5Checksum?: string
  appProperties?: Record<string, string>
}

export interface DriveUploadInput {
  folderId: string
  name: string
  mimeType: string
  content: Uint8Array
  /** Dosyaya eklenen uygulama özellikleri (ör. sha256); yalnızca bu uygulama görür. */
  appProperties: Record<string, string>
}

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
  private readonly timeouts: DriveTimeouts

  constructor(
    private readonly auth: DriveAuth,
    private readonly fetchImpl: FetchLike = fetch,
    timeouts: Partial<DriveTimeouts> = {}
  ) {
    this.timeouts = { ...DEFAULT_DRIVE_TIMEOUTS, ...timeouts }
  }

  /** Yetkili istek; 401'de belirteci bırakıp bir kez yeniden dener. */
  async request(
    url: string,
    init: RequestInit = {},
    retried = false,
    timeoutMs = this.timeouts.requestMs
  ): Promise<Response> {
    const token = await this.auth.getAccessToken()
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        ...init,
        // Bağlantı asılı kalırsa (ağ koptu ama hata gelmedi) istek zaman aşımıyla kesilir.
        signal: AbortSignal.timeout(timeoutMs),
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
      return this.request(url, init, true, timeoutMs)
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

  /**
   * Klasörde, verilen uygulama özelliğine sahip (çöpte olmayan) dosyalar. Yükleme yarıda kesilip
   * kayıt yazılamadıysa aynı yedeğin ikinci kez gönderilmemesi için kullanılır.
   */
  async findByAppProperty(
    folderId: string,
    key: string,
    value: string
  ): Promise<DriveUploadedFile[]> {
    const q =
      `${quoteQuery(folderId)} in parents and trashed=false and ` +
      `appProperties has { key=${quoteQuery(key)} and value=${quoteQuery(value)} }`
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      fields: `files(${UPLOAD_FIELDS})`,
      pageSize: '10'
    })
    const res = await this.request(`${DRIVE_API}/files?${params.toString()}`)
    const body = (await res.json()) as { files?: DriveUploadedFile[] }
    return body.files ?? []
  }

  /**
   * Dosyayı devam ettirilebilir (resumable) oturumla yükler: önce üst veri ile oturum açılır, sonra
   * içerik tek parçada gönderilir. Boyut ve md5 doğrulaması çağırandadır.
   */
  async uploadFile(input: DriveUploadInput): Promise<DriveUploadedFile> {
    const start = await this.request(
      `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=${UPLOAD_FIELDS}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': input.mimeType,
          'X-Upload-Content-Length': String(input.content.byteLength)
        },
        body: JSON.stringify({
          name: input.name,
          mimeType: input.mimeType,
          parents: [input.folderId],
          appProperties: input.appProperties
        })
      }
    )
    const sessionUrl = start.headers.get('Location')
    if (!sessionUrl?.startsWith(DRIVE_UPLOAD_API)) throw new DriveError(DriveFailure.OTHER)
    const res = await this.request(
      sessionUrl,
      { method: 'PUT', headers: { 'Content-Type': input.mimeType }, body: input.content },
      false,
      uploadTimeoutMs(input.content.byteLength, this.timeouts)
    )
    return (await res.json()) as DriveUploadedFile
  }

  /**
   * Klasördeki, çöpte olmayan ve bu uygulamanın görebildiği tüm dosyalar (sayfa sayfa okunur).
   * `drive.file` kapsamında kullanıcının klasöre elle koyduğu dosyalar burada görünmez.
   */
  async listFolderFiles(folderId: string): Promise<DriveUploadedFile[]> {
    const files: DriveUploadedFile[] = []
    let pageToken: string | undefined
    do {
      const params = new URLSearchParams({
        q: `${quoteQuery(folderId)} in parents and trashed=false`,
        spaces: 'drive',
        fields: `nextPageToken,files(${UPLOAD_FIELDS})`,
        pageSize: '200'
      })
      if (pageToken) params.set('pageToken', pageToken)
      const res = await this.request(`${DRIVE_API}/files?${params.toString()}`)
      const body = (await res.json()) as { files?: DriveUploadedFile[]; nextPageToken?: string }
      files.push(...(body.files ?? []))
      pageToken = body.nextPageToken
    } while (pageToken)
    return files
  }

  /** Yüklenmiş dosyanın bilgisi (ad, boyut, md5, özellikler); yoksa null. */
  async getUploadedFile(id: string): Promise<DriveUploadedFile | null> {
    try {
      const res = await this.request(
        `${DRIVE_API}/files/${encodeURIComponent(id)}?fields=${UPLOAD_FIELDS},trashed`
      )
      const file = (await res.json()) as DriveUploadedFile & { trashed?: boolean }
      return file.trashed ? null : file
    } catch (err) {
      if (err instanceof DriveError && err.status === 404) return null
      throw err
    }
  }

  /**
   * Dosyanın içeriğini `destPath`'e indirir (akış olarak; bellek şişmez). Süre boyuta göre uzar.
   * Bağlantı koparsa NETWORK hatası; dosya yazılamazsa (disk dolu, izin) dosya sistemi hatası aynen
   * iletilir. Yarım dosyayı silmek çağırana kalır.
   */
  async downloadFile(id: string, destPath: string, sizeHint = 0): Promise<void> {
    const res = await this.request(
      `${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`,
      {},
      false,
      uploadTimeoutMs(sizeHint, this.timeouts)
    )
    if (!res.body) throw new DriveError(DriveFailure.OTHER)
    try {
      await pipeline(
        Readable.fromWeb(res.body as unknown as NodeReadableStream<Uint8Array>),
        createWriteStream(destPath)
      )
    } catch (err) {
      if (isLocalWriteError(err)) throw err
      throw new DriveError(DriveFailure.NETWORK)
    }
  }

  /** Dosyayı Drive çöp kutusuna taşır (kalıcı silmez). */
  async trashFile(id: string): Promise<void> {
    await this.request(`${DRIVE_API}/files/${encodeURIComponent(id)}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ trashed: true })
    })
  }
}
