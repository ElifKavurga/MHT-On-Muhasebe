import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DRIVE_FILE_SCOPE,
  describeGoogleConfig,
  getGoogleConfig,
  parseGoogleConfig
} from './google-config'

const VALID = '1234567890-abcdefghij0123456789klmnopqr.apps.googleusercontent.com'

describe('parseGoogleConfig', () => {
  it('geçerli kimlikte etkin ve yalnızca drive.file kapsamı', () => {
    expect(parseGoogleConfig(VALID)).toEqual({
      enabled: true,
      clientId: VALID,
      scopes: [DRIVE_FILE_SCOPE]
    })
    expect(DRIVE_FILE_SCOPE).toBe('https://www.googleapis.com/auth/drive.file')
  })

  it('baştaki/sondaki boşluk temizlenir', () => {
    expect(parseGoogleConfig(`  ${VALID}\n`)).toMatchObject({ enabled: true, clientId: VALID })
  })

  it.each([undefined, '', '   '])('boş değer (%j): kapalı, neden "missing"', (raw) => {
    expect(parseGoogleConfig(raw)).toEqual({ enabled: false, reason: 'missing' })
  })

  it.each([
    'abc',
    'GOCSPX-gizli-deger',
    '1234567890-abc.apps.googleusercontent.com.evil.example',
    'abc-def.apps.googleusercontent.com',
    `${VALID} ek`
  ])('biçimsiz değer (%s): kapalı, neden "invalid"', (raw) => {
    expect(parseGoogleConfig(raw)).toEqual({ enabled: false, reason: 'invalid' })
  })

  it('durum metni kimliğin kendisini içermez', () => {
    for (const raw of [VALID, '', 'abc']) {
      const text = describeGoogleConfig(parseGoogleConfig(raw))
      expect(text).not.toContain(VALID)
      expect(text).toMatch(/^Google Drive bağlantısı/)
    }
  })

  it('getGoogleConfig derleme ortamından okur ve hata vermez', () => {
    expect(['missing', 'invalid', undefined]).toContain(
      (getGoogleConfig() as { reason?: string }).reason
    )
  })
})

describe('depo kuralları', () => {
  it('.env.example değersizdir ve .gitignore .env dosyasını dışlar', () => {
    const example = readFileSync('.env.example', 'utf8')
    expect(example).toMatch(/^MAIN_VITE_GOOGLE_CLIENT_ID=$/m)
    const ignore = readFileSync('.gitignore', 'utf8').split(/\r?\n/)
    expect(ignore).toContain('.env')
    expect(ignore).toContain('!.env.example')
  })
})
