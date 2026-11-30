import { existsSync, rmSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'

/**
 * Electron `safeStorage`'ın kullanılan kısmı (testte sahtesi verilir). Windows'ta DPAPI kullanır.
 * Electron 45'te senkron sürümler kullanımdan kalktığı için asenkron sürümler kullanılır.
 */
export interface SecretBox {
  isAvailable(): Promise<boolean>
  encrypt(plain: string): Promise<Buffer>
  /** `shouldReEncrypt`: anahtar değiştiyse veri yeniden şifrelenip kaydedilmelidir. */
  decrypt(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

/** Diskte şifreli tutulan bağlantı bilgisi. Erişim belirteci saklanmaz, yalnızca bellekte durur. */
export interface StoredGoogleCredentials {
  version: 1
  refreshToken: string
  scopes: string[]
  /** UTC ISO; bağlantının kurulduğu an. */
  connectedAt: string
}

export const TOKEN_FILE_NAME = 'google-token.bin'

export type LoadResult = StoredGoogleCredentials | 'none' | 'unreadable'

function isCredentials(value: unknown): value is StoredGoogleCredentials {
  const v = value as Partial<StoredGoogleCredentials> | null
  return (
    typeof v === 'object' &&
    v !== null &&
    v.version === 1 &&
    typeof v.refreshToken === 'string' &&
    v.refreshToken !== '' &&
    Array.isArray(v.scopes) &&
    typeof v.connectedAt === 'string'
  )
}

/**
 * Google yenileme belirtecini `safeStorage` ile şifreleyip veri klasöründeki tek bir dosyada tutar.
 * Veritabanına yazılmaz (yedeklerle başka bilgisayara taşınmasın). Dosya önce geçici adla yazılır;
 * yarım dosya kalmaz. Şifre çözülemeyen dosya (başka kullanıcı/bilgisayar, bozulma) silinir.
 */
export class GoogleTokenStore {
  constructor(
    private readonly filePath: string,
    private readonly box: SecretBox
  ) {}

  async isAvailable(): Promise<boolean> {
    try {
      return await this.box.isAvailable()
    } catch {
      return false
    }
  }

  async save(credentials: StoredGoogleCredentials): Promise<void> {
    const encrypted = await this.box.encrypt(JSON.stringify(credentials))
    const temp = `${this.filePath}.tmp`
    await writeFile(temp, encrypted)
    await rename(temp, this.filePath)
  }

  async load(): Promise<LoadResult> {
    if (!existsSync(this.filePath)) return 'none'
    try {
      const { result, shouldReEncrypt } = await this.box.decrypt(await readFile(this.filePath))
      const parsed: unknown = JSON.parse(result)
      if (!isCredentials(parsed)) throw new Error('geçersiz içerik')
      if (shouldReEncrypt) await this.save(parsed)
      return parsed
    } catch {
      this.clear()
      return 'unreadable'
    }
  }

  clear(): void {
    rmSync(this.filePath, { force: true })
    rmSync(`${this.filePath}.tmp`, { force: true })
  }
}
