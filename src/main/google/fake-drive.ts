import { DRIVE_API, type DriveFile, FOLDER_MIME } from './drive-client'

/**
 * Yalnızca testler için: Drive v3 REST uç noktalarının bellek içi taklidi (`drive.file` gibi,
 * yalnızca bu uygulamanın oluşturduğu dosyalar). Uygulama kodunda kullanılmaz.
 */
export class FakeDrive {
  files = new Map<string, DriveFile & { parents: string[]; content?: Uint8Array }>()
  requests: { method: string; url: string; auth: string | null }[] = []
  /** Sıradaki isteklere verilecek zorla hata (ör. 401, 500, ağ hatası). */
  failNext: (number | 'network')[] = []
  private nextId = 1
  private clock = Date.UTC(2026, 10, 30, 10, 0)

  addFile(file: Partial<DriveFile> & { name: string; parents?: string[] }): DriveFile {
    const id = file.id ?? `id${String(this.nextId++)}`
    const full = {
      id,
      name: file.name,
      mimeType: file.mimeType ?? 'application/octet-stream',
      trashed: file.trashed ?? false,
      createdTime: file.createdTime ?? new Date((this.clock += 1000)).toISOString(),
      parents: file.parents ?? []
    }
    this.files.set(id, full)
    return full
  }

  fetch = (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET'
    const auth = new Headers(init.headers).get('Authorization')
    this.requests.push({ method, url, auth })
    const forced = this.failNext.shift()
    if (forced === 'network') return Promise.reject(new Error('ENOTFOUND'))
    if (typeof forced === 'number') {
      return Promise.resolve(Response.json({ error: { code: forced } }, { status: forced }))
    }
    if (auth !== 'Bearer ERISIM') {
      return Promise.resolve(Response.json({ error: { code: 401 } }, { status: 401 }))
    }

    const u = new URL(url)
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
      return Promise.resolve(
        file ? Response.json(pick(file)) : Response.json({ error: { code: 404 } }, { status: 404 })
      )
    }
    if (method === 'GET' && path === '/files') {
      const q = u.searchParams.get('q') ?? ''
      const name = /name='((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1')
      const folderOnly = q.includes(`mimeType='${FOLDER_MIME}'`)
      const list = [...this.files.values()]
        .filter((f) => !f.trashed)
        .filter((f) => (name === undefined ? true : f.name === name))
        .filter((f) => (folderOnly ? f.mimeType === FOLDER_MIME : true))
        .sort((a, b) => a.createdTime.localeCompare(b.createdTime))
      return Promise.resolve(Response.json({ files: list.map(pick) }))
    }
    if (method === 'POST' && path === '/files') {
      const body = JSON.parse(init.body as string) as { name: string; mimeType: string }
      return Promise.resolve(Response.json(pick(this.addFile(body))))
    }
    return Promise.resolve(Response.json({ error: { code: 400 } }, { status: 400 }))
  }
}
