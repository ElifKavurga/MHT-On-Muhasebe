import { createHash } from 'node:crypto'
import { DRIVE_API, DRIVE_UPLOAD_API, type DriveFile, FOLDER_MIME } from './drive-client'

type FakeFile = DriveFile & {
  parents: string[]
  content?: Uint8Array
  appProperties?: Record<string, string>
}

/**
 * Yalnızca testler için: Drive v3 REST uç noktalarının bellek içi taklidi (`drive.file` gibi,
 * yalnızca bu uygulamanın oluşturduğu dosyalar). Uygulama kodunda kullanılmaz.
 */
export class FakeDrive {
  files = new Map<string, FakeFile>()
  /** İnternet kesintisi: verilirse her istek bu kodlu ağ hatasıyla reddedilir. */
  offline: 'ENOTFOUND' | 'ECONNRESET' | 'ETIMEDOUT' | null = null
  /**
   * true ise sıradaki içerik gönderimi Drive'a ulaşıp dosya oluşur ama yanıt gelmeden bağlantı
   * kopar (yükleme yarıda kesildi taklidi).
   */
  loseNextUploadResponse = false
  /** true ise yüklenen içeriğin md5'i yanlış döner (bozuk aktarım taklidi). */
  corruptUploads = false
  private sessions = new Map<
    string,
    { name: string; mimeType: string; parents: string[]; appProperties?: Record<string, string> }
  >()
  requests: { method: string; url: string; auth: string | null }[] = []
  /** Sıradaki isteklere verilecek zorla hata (ör. 401, 500, ağ hatası). */
  failNext: (number | 'network')[] = []
  private nextId = 1
  private clock = Date.UTC(2026, 10, 30, 10, 0)

  addFile(
    file: Partial<DriveFile> & {
      name: string
      parents?: string[]
      content?: Uint8Array
      appProperties?: Record<string, string>
    }
  ): FakeFile {
    const id = file.id ?? `id${String(this.nextId++)}`
    const full = {
      id,
      name: file.name,
      mimeType: file.mimeType ?? 'application/octet-stream',
      trashed: file.trashed ?? false,
      createdTime: file.createdTime ?? new Date((this.clock += 1000)).toISOString(),
      parents: file.parents ?? [],
      content: file.content,
      appProperties: file.appProperties
    }
    this.files.set(id, full)
    return full
  }

  fetch = (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET'
    const auth = new Headers(init.headers).get('Authorization')
    this.requests.push({ method, url, auth })
    if (this.offline) {
      const err = Object.assign(new TypeError('fetch failed'), {
        cause: Object.assign(new Error(this.offline), { code: this.offline })
      })
      return Promise.reject(err)
    }
    const forced = this.failNext.shift()
    if (forced === 'network') return Promise.reject(new Error('ENOTFOUND'))
    if (typeof forced === 'number') {
      return Promise.resolve(Response.json({ error: { code: forced } }, { status: forced }))
    }
    if (auth !== 'Bearer ERISIM') {
      return Promise.resolve(Response.json({ error: { code: 401 } }, { status: 401 }))
    }

    const u = new URL(url)
    if (url.startsWith(DRIVE_UPLOAD_API)) {
      // handleUpload'ın fırlattığı hata (kopan bağlantı taklidi) reddedilen söz olur.
      return Promise.resolve().then(() => this.handleUpload(u, method, init))
    }
    const path = u.pathname.replace(new URL(DRIVE_API).pathname, '')
    const pick = (f: DriveFile) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      trashed: f.trashed,
      createdTime: f.createdTime
    })

    if (method === 'GET' && path.startsWith('/files/')) {
      const file = this.files.get(decodeURIComponent(path.slice('/files/'.length)))
      if (!file) return Promise.resolve(Response.json({ error: { code: 404 } }, { status: 404 }))
      if (u.searchParams.get('alt') === 'media') {
        return Promise.resolve(new Response(file.content ?? new Uint8Array(), { status: 200 }))
      }
      return Promise.resolve(Response.json({ ...pick(file), ...this.uploadInfo(file) }))
    }
    if (method === 'GET' && path === '/files') {
      const q = u.searchParams.get('q') ?? ''
      const name = /name='((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1')
      const folderOnly = q.includes(`mimeType='${FOLDER_MIME}'`)
      const parent = /^'([^']+)' in parents/.exec(q)?.[1]
      const prop = /appProperties has \{ key='([^']*)' and value='([^']*)' \}/.exec(q)
      const list = [...this.files.values()]
        .filter((f) => !f.trashed)
        .filter((f) => (parent === undefined ? true : f.parents.includes(parent)))
        .filter((f) => (prop ? f.appProperties?.[prop[1] ?? ''] === prop[2] : true))
        .filter((f) => (name === undefined ? true : f.name === name))
        .filter((f) => (folderOnly ? f.mimeType === FOLDER_MIME : true))
        .sort((a, b) => a.createdTime.localeCompare(b.createdTime))
      // Sayfalama: pageSize kadar dosya, devamı için nextPageToken (başlangıç sırası).
      const size = Number(u.searchParams.get('pageSize') ?? list.length) || list.length
      const start = Number(u.searchParams.get('pageToken') ?? 0)
      const page = list.slice(start, start + size)
      const next = start + size < list.length ? String(start + size) : undefined
      return Promise.resolve(
        Response.json({
          files: page.map((f) => ({ ...pick(f), ...this.uploadInfo(f) })),
          ...(next ? { nextPageToken: next } : {})
        })
      )
    }
    if (method === 'POST' && path === '/files') {
      const body = JSON.parse(init.body as string) as { name: string; mimeType: string }
      return Promise.resolve(Response.json(pick(this.addFile(body))))
    }
    if (method === 'PATCH' && path.startsWith('/files/')) {
      const file = this.files.get(decodeURIComponent(path.slice('/files/'.length)))
      if (!file) return Promise.resolve(Response.json({ error: { code: 404 } }, { status: 404 }))
      const body = JSON.parse(init.body as string) as { trashed?: boolean }
      if (body.trashed !== undefined) file.trashed = body.trashed
      return Promise.resolve(Response.json({ id: file.id }))
    }
    return Promise.resolve(Response.json({ error: { code: 400 } }, { status: 400 }))
  }

  /** Klasördeki (çöpte olmayan) yüklenmiş dosyalar. */
  filesIn(folderId: string): FakeFile[] {
    return [...this.files.values()].filter((f) => !f.trashed && f.parents.includes(folderId))
  }

  private uploadInfo(f: FakeFile): {
    size?: string
    md5Checksum?: string
    appProperties?: Record<string, string>
  } {
    if (!f.content) return f.appProperties ? { appProperties: f.appProperties } : {}
    const md5 = createHash('md5').update(f.content).digest('hex')
    return {
      size: String(f.content.byteLength),
      md5Checksum: md5,
      appProperties: f.appProperties
    }
  }

  private handleUpload(u: URL, method: string, init: RequestInit): Response {
    if (method === 'POST' && u.searchParams.get('uploadType') === 'resumable') {
      const meta = JSON.parse(init.body as string) as {
        name: string
        mimeType: string
        parents: string[]
        appProperties?: Record<string, string>
      }
      const sessionId = `s${String(this.sessions.size + 1)}`
      this.sessions.set(sessionId, meta)
      return new Response(null, {
        status: 200,
        headers: {
          Location: `${DRIVE_UPLOAD_API}/files?uploadType=resumable&upload_id=${sessionId}`
        }
      })
    }
    const session = this.sessions.get(u.searchParams.get('upload_id') ?? '')
    if (method === 'PUT' && session) {
      const content = new Uint8Array(init.body as Uint8Array)
      const file = this.addFile({ ...session, content })
      if (this.loseNextUploadResponse) {
        this.loseNextUploadResponse = false
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
      }
      const info = this.uploadInfo(file)
      return Response.json({
        id: file.id,
        name: file.name,
        ...info,
        md5Checksum: this.corruptUploads ? '0'.repeat(32) : info.md5Checksum
      })
    }
    return Response.json({ error: { code: 400 } }, { status: 400 })
  }
}
