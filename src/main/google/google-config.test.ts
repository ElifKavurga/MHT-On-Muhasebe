import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DRIVE_FILE_SCOPE,
  describeGoogleConfig,
  getGoogleConfig,
  parseGoogleConfig
} from './google-config'

const VALID = '1234567890-abcdefghij0123456789klmnopqr.apps.googleusercontent.com'
const SECRET = 'GOCSPX-ornekDeger_123'

describe('parseGoogleConfig', () => {
  it('geçerli kimlikte etkin ve yalnızca drive.file kapsamı', () => {
    expect(parseGoogleConfig(VALID, SECRET)).toEqual({
      enabled: true,
      clientId: VALID,
      clientSecret: SECRET,
      scopes: [DRIVE_FILE_SCOPE]
    })
    expect(DRIVE_FILE_SCOPE).toBe('https://www.googleapis.com/auth/drive.file')
  })

  it('baştaki/sondaki boşluk temizlenir', () => {
    expect(parseGoogleConfig(`  ${VALID}\n`, ` ${SECRET} `)).toMatchObject({
      enabled: true,
      clientId: VALID,
      clientSecret: SECRET
    })
  })

  it.each([undefined, '', '   '])('boş değer (%j): kapalı, neden "missing"', (raw) => {
    expect(parseGoogleConfig(raw, SECRET)).toEqual({ enabled: false, reason: 'missing' })
  })

  it.each([
    'abc',
    'GOCSPX-gizli-deger',
    '1234567890-abc.apps.googleusercontent.com.evil.example',
    'abc-def.apps.googleusercontent.com',
    `${VALID} ek`
  ])('biçimsiz değer (%s): kapalı, neden "invalid"', (raw) => {
    expect(parseGoogleConfig(raw, SECRET)).toEqual({ enabled: false, reason: 'invalid' })
  })

  it.each([
    [undefined, 'secret-missing'],
    ['', 'secret-missing'],
    ['kisa', 'secret-invalid'],
    ['GOCSPX boşluklu değer', 'secret-invalid']
  ])('sır %j: kapalı, neden %s', (secret, reason) => {
    expect(parseGoogleConfig(VALID, secret)).toEqual({ enabled: false, reason })
  })

  it('durum metni kimliği ve sırrı içermez', () => {
    for (const [id, secret] of [
      [VALID, SECRET],
      ['', SECRET],
      ['abc', SECRET],
      [VALID, undefined],
      [VALID, 'kisa']
    ] as const) {
      const text = describeGoogleConfig(parseGoogleConfig(id, secret))
      expect(text).not.toContain(VALID)
      expect(text).not.toContain(SECRET)
      expect(text).toMatch(/^Google Drive bağlantısı/)
    }
    expect(describeGoogleConfig(parseGoogleConfig(VALID, undefined))).toBe(
      'Google Drive bağlantısı kapalı: istemci sırrı tanımlı değil'
    )
  })

  it('getGoogleConfig derleme ortamından okur ve hata vermez', () => {
    expect(['missing', 'invalid', 'secret-missing', 'secret-invalid', undefined]).toContain(
      (getGoogleConfig() as { reason?: string }).reason
    )
  })
})

describe('depo kuralları', () => {
  it('.env.example değersizdir ve .gitignore .env dosyasını dışlar', () => {
    const example = readFileSync('.env.example', 'utf8')
    expect(example).toMatch(/^MAIN_VITE_GOOGLE_CLIENT_ID=$/m)
    expect(example).toMatch(/^MAIN_VITE_GOOGLE_CLIENT_SECRET=$/m)
    const ignore = readFileSync('.gitignore', 'utf8').split(/\r?\n/)
    expect(ignore).toContain('.env')
    expect(ignore).toContain('!.env.example')
  })
})
