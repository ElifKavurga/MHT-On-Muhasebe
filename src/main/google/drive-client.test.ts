import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DRIVE_UPLOAD_API, type DriveAuth, DriveClient, DriveFailure } from './drive-client'

/** S9-A4.3: yarım ya da beklenmeyen Drive yanıtları. */

const auth: DriveAuth = {
  getAccessToken: () => Promise.resolve('ERISIM'),
  invalidateAccessToken: () => undefined
}
const client = (reply: () => Response): DriveClient =>
  new DriveClient(auth, () => Promise.resolve(reply()))

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-drive-client-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const input = {
  folderId: 'k1',
  name: 'a.db.gz',
  mimeType: 'application/gzip',
  content: new Uint8Array([1]),
  appProperties: {}
}

describe('DriveClient hata yanıtları', () => {
  it.each([null, 'https://baska.example/yukle'])(
    'yükleme oturumu adresi %s ise içerik gönderilmez',
    async (location) => {
      const sent: string[] = []
      const c = new DriveClient(auth, (url) => {
        sent.push(url)
        return Promise.resolve(
          new Response(null, location ? { headers: { Location: location } } : {})
        )
      })
      await expect(c.uploadFile(input)).rejects.toMatchObject({ reason: DriveFailure.OTHER })
      expect(sent).toHaveLength(1)
      expect(sent[0]?.startsWith(DRIVE_UPLOAD_API)).toBe(true)
    }
  )

  it('gövdesiz indirme yanıtı hata sayılır', async () => {
    const c = client(() => new Response(null))
    await expect(c.downloadFile('d1', join(dir, 'a'))).rejects.toMatchObject({
      reason: DriveFailure.OTHER
    })
  })

  it('indirme sırasında bağlantı koparsa ağ hatası', async () => {
    const c = client(
      () =>
        new Response(
          new ReadableStream({
            start: (s) => {
              s.error(new TypeError('terminated'))
            }
          })
        )
    )
    await expect(c.downloadFile('d1', join(dir, 'a'))).rejects.toMatchObject({
      reason: DriveFailure.NETWORK
    })
  })

  it('dosya bilgisinde 404 dışındaki hata "dosya yok" sayılmaz', async () => {
    const c = client(() => new Response('{}', { status: 500 }))
    await expect(c.getUploadedFile('d1')).rejects.toMatchObject({ reason: DriveFailure.SERVER })
  })
})
