import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeSecretBox as fakeBox } from './fake-secret-box'
import { GoogleTokenStore, type SecretBox, type StoredGoogleCredentials } from './token-store'

const CREDS: StoredGoogleCredentials = {
  version: 1,
  refreshToken: '1//gizli-yenileme-belirteci',
  scopes: ['https://www.googleapis.com/auth/drive.file'],
  connectedAt: '2026-11-30T10:00:00.000Z'
}

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-token-store-'))
  file = join(dir, 'google-token.bin')
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('GoogleTokenStore', () => {
  it('kaydedilen bilgi şifreli yazılır ve aynen okunur', async () => {
    const store = new GoogleTokenStore(file, fakeBox())
    expect(await store.load()).toBe('none')
    await store.save(CREDS)
    expect(readFileSync(file).toString()).not.toContain(CREDS.refreshToken)
    expect(existsSync(`${file}.tmp`)).toBe(false)
    expect(await new GoogleTokenStore(file, fakeBox()).load()).toEqual(CREDS)
  })

  it('çözülemeyen dosya (başka kullanıcı/bilgisayar) silinir ve "unreadable" döner', async () => {
    writeFileSync(file, 'başka bilgisayarın şifresi')
    const store = new GoogleTokenStore(file, fakeBox())
    expect(await store.load()).toBe('unreadable')
    expect(existsSync(file)).toBe(false)
  })

  it('içeriği eksik/bozuk dosya "unreadable"', async () => {
    const box = fakeBox()
    writeFileSync(file, await box.encrypt(JSON.stringify({ version: 1, refreshToken: '' })))
    expect(await new GoogleTokenStore(file, box).load()).toBe('unreadable')
  })

  it('clear dosyayı siler; olmayan dosyada hata vermez', async () => {
    const store = new GoogleTokenStore(file, fakeBox())
    await store.save(CREDS)
    store.clear()
    expect(existsSync(file)).toBe(false)
    store.clear()
  })

  it('güvenli saklama yoksa veya kontrol hata verirse kullanılamaz', async () => {
    expect(await new GoogleTokenStore(file, fakeBox(false)).isAvailable()).toBe(false)
    const throwing: SecretBox = {
      ...fakeBox(),
      isAvailable: () => {
        throw new Error('hazır değil')
      }
    }
    expect(await new GoogleTokenStore(file, throwing).isAvailable()).toBe(false)
  })
})

describe('anahtar değişimi', () => {
  it('safeStorage yeniden şifreleme isterse dosya yeniden yazılır', async () => {
    const base = fakeBox()
    const encryptCalls: string[] = []
    const rotating: SecretBox = {
      ...base,
      encrypt: (plain) => {
        encryptCalls.push(plain)
        return base.encrypt(plain)
      },
      decrypt: async (encrypted) => ({ ...(await base.decrypt(encrypted)), shouldReEncrypt: true })
    }
    const store = new GoogleTokenStore(file, rotating)
    await store.save(CREDS)
    expect(await store.load()).toEqual(CREDS)
    expect(encryptCalls).toHaveLength(2)
  })
})
