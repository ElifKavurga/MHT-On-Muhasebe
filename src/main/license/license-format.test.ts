import { createPublicKey, generateKeyPairSync, type KeyObject } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  LICENSE_TEXT_PREFIX,
  majorOf,
  parseLicenseText,
  signLicense,
  toLicenseText,
  verifyLicense,
  type LicensePayload
} from './license-format'
import { LICENSE_PUBLIC_KEY_PEM } from './license-public-key'
import { deriveMachineId, isValidMachineId, normalizeMachineId, sameMachineId } from './machine-id'

const BOM = String.fromCharCode(0xfeff)
const MACHINE_A = deriveMachineId('11111111-aaaa-bbbb-cccc-000000000001')
const MACHINE_B = deriveMachineId('22222222-aaaa-bbbb-cccc-000000000002')

let privateKey: KeyObject
let publicKeyPem: string
let otherPublicKeyPem: string

beforeAll(() => {
  const pair = generateKeyPairSync('ed25519')
  privateKey = pair.privateKey
  publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  otherPublicKeyPem = generateKeyPairSync('ed25519')
    .publicKey.export({ type: 'spki', format: 'pem' })
    .toString()
})

function payload(over: Partial<LicensePayload> = {}): LicensePayload {
  return {
    v: 1,
    lisansNo: 'L-0001',
    bilgisayarKimligi: MACHINE_A,
    musteri: 'Örnek Ticaret Ltd. Şti.',
    anaSurum: 1,
    verilis: '2026-12-02',
    ...over
  }
}

const ctx = (over: { machineId?: string; appVersion?: string; key?: string | null } = {}) => ({
  publicKeyPem: over.key === undefined ? publicKeyPem : over.key,
  machineId: over.machineId ?? MACHINE_A,
  appVersion: over.appVersion ?? '1.0.3'
})

describe('bilgisayar kimliği', () => {
  it('MHT-XXXXX-XXXXX-XXXXX-XXXXX biçiminde ve kararlı', () => {
    expect(MACHINE_A).toMatch(/^MHT(-[A-HJ-NP-Z2-9]{5}){4}$/)
    expect(deriveMachineId('11111111-aaaa-bbbb-cccc-000000000001')).toBe(MACHINE_A)
  })

  it('büyük/küçük harf ve kenar boşluğu fark etmez, farklı makine farklı kimlik verir', () => {
    expect(deriveMachineId('  11111111-AAAA-BBBB-CCCC-000000000001\n')).toBe(MACHINE_A)
    expect(MACHINE_B).not.toBe(MACHINE_A)
  })

  it('ham değeri içermez', () => {
    expect(MACHINE_A.toLowerCase()).not.toContain('11111111')
  })

  it('yazım biçimi toleranslı karşılaştırılır', () => {
    const loose = MACHINE_A.toLowerCase().replace(/-/g, ' ')
    expect(normalizeMachineId(loose)).toBe(normalizeMachineId(MACHINE_A))
    expect(sameMachineId(loose, MACHINE_A)).toBe(true)
    expect(sameMachineId(MACHINE_B, MACHINE_A)).toBe(false)
    expect(isValidMachineId('MHT-AAAAA')).toBe(false)
    expect(sameMachineId('', '')).toBe(false)
  })
})

describe('verifyLicense', () => {
  it('geçerli lisansı kabul eder', () => {
    const lic = signLicense(payload(), privateKey)
    const res = verifyLicense(lic, ctx())
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.license.musteri).toBe('Örnek Ticaret Ltd. Şti.')
  })

  it('1.x içindeki her sürümde geçerlidir', () => {
    const lic = signLicense(payload(), privateKey)
    for (const v of ['1.0.0', '1.0.9', '1.4.2'])
      expect(verifyLicense(lic, ctx({ appVersion: v })).ok).toBe(true)
  })

  it('başka bilgisayarda reddeder (WRONG_MACHINE)', () => {
    const lic = signLicense(payload(), privateKey)
    const res = verifyLicense(lic, ctx({ machineId: MACHINE_B }))
    expect(res).toMatchObject({ ok: false, code: 'WRONG_MACHINE' })
  })

  it('başka ana sürümde reddeder (WRONG_MAJOR)', () => {
    const lic = signLicense(payload(), privateKey)
    expect(verifyLicense(lic, ctx({ appVersion: '2.0.0' }))).toMatchObject({ code: 'WRONG_MAJOR' })
    expect(verifyLicense(lic, ctx({ appVersion: 'abc' }))).toMatchObject({ code: 'WRONG_MAJOR' })
  })

  it('içeriği değiştirilmiş lisansı reddeder (BAD_SIGNATURE)', () => {
    const lic = signLicense(payload(), privateKey)
    // Lisansı kendi bilgisayarına çevirmeye çalışan: kimlik değişir, imza tutmaz.
    const forged = { ...lic, bilgisayarKimligi: MACHINE_B }
    expect(verifyLicense(forged, ctx({ machineId: MACHINE_B }))).toMatchObject({
      code: 'BAD_SIGNATURE'
    })
    expect(verifyLicense({ ...lic, musteri: 'Başkası' }, ctx())).toMatchObject({
      code: 'BAD_SIGNATURE'
    })
    expect(verifyLicense({ ...lic, anaSurum: 2 }, ctx({ appVersion: '2.0.0' }))).toMatchObject({
      code: 'BAD_SIGNATURE'
    })
  })

  it('imzası bozulmuş ya da başka anahtarla atılmış lisansı reddeder', () => {
    const lic = signLicense(payload(), privateKey)
    expect(verifyLicense({ ...lic, imza: 'AAAA' }, ctx())).toMatchObject({ code: 'BAD_SIGNATURE' })
    expect(verifyLicense(lic, ctx({ key: otherPublicKeyPem }))).toMatchObject({
      code: 'BAD_SIGNATURE'
    })
    expect(verifyLicense(lic, ctx({ key: 'bozuk pem' }))).toMatchObject({ code: 'BAD_SIGNATURE' })
  })

  it('açık anahtar yoksa hiçbir lisansı kabul etmez (NO_PUBLIC_KEY)', () => {
    const lic = signLicense(payload(), privateKey)
    expect(verifyLicense(lic, ctx({ key: null }))).toMatchObject({
      ok: false,
      code: 'NO_PUBLIC_KEY'
    })
  })

  it('desteklenmeyen biçim sürümünü reddeder', () => {
    const lic = signLicense(payload({ v: 2 }), privateKey)
    expect(verifyLicense(lic, ctx())).toMatchObject({ code: 'UNSUPPORTED_VERSION' })
  })

  it('hata mesajları Türkçe ve ne yapılacağını söyler', () => {
    const res = verifyLicense('anlamsız', ctx())
    expect(res).toMatchObject({ ok: false, code: 'MALFORMED' })
    if (!res.ok) expect(res.message).toMatch(/lisans/i)
  })

  it('gömülü açık anahtar ya henüz yok (null) ya da geçerli bir Ed25519 açık anahtarı', () => {
    if (LICENSE_PUBLIC_KEY_PEM === null) return
    const key = createPublicKey(LICENSE_PUBLIC_KEY_PEM)
    expect(key.asymmetricKeyType).toBe('ed25519')
    // Gömülü anahtarla, test anahtarıyla imzalanmış lisans geçmemeli.
    const lic = signLicense(payload(), privateKey)
    expect(
      verifyLicense(lic, {
        publicKeyPem: LICENSE_PUBLIC_KEY_PEM,
        machineId: MACHINE_A,
        appVersion: '1.0.0'
      })
    ).toMatchObject({ code: 'BAD_SIGNATURE' })
  })
})

describe('metin biçimleri', () => {
  it('JSON dosyası ve tek satırlık metin aynı lisansı verir', () => {
    const lic = signLicense(payload(), privateKey)
    const text = toLicenseText(lic)
    expect(text.startsWith(LICENSE_TEXT_PREFIX)).toBe(true)
    expect(text).not.toContain('\n')
    expect(parseLicenseText(text)).toEqual(lic)
    expect(parseLicenseText(JSON.stringify(lic, null, 2))).toEqual(lic)
    expect(verifyLicense(text, ctx()).ok).toBe(true)
  })

  it('BOM, boşluk ve satır sonlarına dayanıklı', () => {
    const lic = signLicense(payload(), privateKey)
    const text = toLicenseText(lic)
    const wrapped = `${BOM}  ${text.slice(0, 40)}\r\n${text.slice(40)}  \r\n`
    expect(verifyLicense(wrapped, ctx()).ok).toBe(true)
  })

  it('bozuk, eksik alanlı ya da boş girdi MALFORMED olur', () => {
    const lic = signLicense(payload(), privateKey)
    const noSig: Partial<typeof lic> = { ...lic }
    delete noSig.imza
    for (const bad of [
      '',
      '   ',
      '{',
      'null',
      JSON.stringify(noSig),
      LICENSE_TEXT_PREFIX + '!!!',
      '[]'
    ]) {
      expect(verifyLicense(bad, ctx())).toMatchObject({ code: 'MALFORMED' })
    }
  })
})

describe('majorOf', () => {
  it('ana sürüm numarasını okur', () => {
    expect(majorOf('1.0.3')).toBe(1)
    expect(majorOf('0.1.0')).toBe(0)
    expect(majorOf('12.4.1')).toBe(12)
    expect(majorOf('x')).toBeNull()
  })
})
