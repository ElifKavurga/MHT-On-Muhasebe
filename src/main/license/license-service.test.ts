import { generateKeyPairSync, type KeyObject } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { signLicense, toLicenseText, type LicensePayload } from './license-format'
import { LicenseService, type LicenseServiceOptions } from './license-service'
import { deriveMachineId } from './machine-id'

const MACHINE = deriveMachineId('guid-bu-bilgisayar')
const OTHER = deriveMachineId('guid-baska-bilgisayar')
const HOUR = 60 * 60 * 1000

let privateKey: KeyObject
let publicKeyPem: string
let dir: string

beforeAll(() => {
  const pair = generateKeyPairSync('ed25519')
  privateKey = pair.privateKey
  publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
})
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-lic-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function payload(over: Partial<LicensePayload> = {}): LicensePayload {
  return {
    v: 1,
    lisansNo: 'L-0001',
    bilgisayarKimligi: MACHINE,
    musteri: 'Örnek Ticaret',
    anaSurum: 1,
    verilis: '2026-12-02',
    ...over
  }
}

function make(
  over: Partial<LicenseServiceOptions> = {},
  trial: { msLeft: number; expired?: boolean; clockTampered?: boolean } = { msLeft: 72 * HOUR }
): LicenseService {
  return new LicenseService({
    enforced: true,
    demo: false,
    appVersion: '1.0.0',
    publicKeyPem,
    getMachineId: () => Promise.resolve(MACHINE),
    licenseFile: join(dir, 'lisans.lisans'),
    trial: {
      evaluate: () =>
        Promise.resolve({
          endsAt: Date.UTC(2026, 11, 5),
          msLeft: trial.msLeft,
          expired: trial.expired ?? trial.msLeft <= 0,
          clockTampered: trial.clockTampered ?? false
        })
    },
    hasData: () => true,
    ...over
  })
}

describe('LicenseService.getStatus', () => {
  it('denetim kapalıyken DEV olur ve deneme/lisans aranmaz', async () => {
    const status = await make({ enforced: false }).getStatus()
    expect(status).toMatchObject({ state: 'DEV', machineId: null, problem: null })
  })

  it('lisans yokken deneme süresi içinde TRIAL', async () => {
    const status = await make().getStatus()
    expect(status).toMatchObject({ state: 'TRIAL', machineId: MACHINE, trialMsLeft: 72 * HOUR })
    expect(status.trialEndsAt).toBe('2026-12-05T00:00:00.000Z')
  })

  it('deneme bitince LOCKED; veri durumu bildirilir', async () => {
    expect(await make({}, { msLeft: 0 }).getStatus()).toMatchObject({
      state: 'LOCKED',
      hasData: true
    })
    expect(await make({ hasData: () => false }, { msLeft: 0 }).getStatus()).toMatchObject({
      state: 'LOCKED',
      hasData: false
    })
  })

  it('saat oynamışsa nedenini söyler', async () => {
    const status = await make({}, { msLeft: 0, expired: true, clockTampered: true }).getStatus()
    expect(status.state).toBe('LOCKED')
    expect(status.problem).toMatch(/saati/)
  })

  it('demo kipinde DEMO olur', async () => {
    expect(await make({ demo: true }).getStatus()).toMatchObject({
      state: 'DEMO',
      machineId: MACHINE
    })
  })

  it('kimlik okunamazsa deneme sürer ama sorun bildirilir, lisans geçmez', async () => {
    const svc = make({ getMachineId: () => Promise.reject(new Error('reg yok')) })
    const status = await svc.getStatus()
    expect(status).toMatchObject({ state: 'TRIAL', machineId: null })
    expect(status.problem).toMatch(/kimliği okunamadı/)
    await expect(svc.install(toLicenseText(signLicense(payload(), privateKey)))).rejects.toThrow(
      /kimliği okunamadı/
    )
  })
})

describe('LicenseService.install', () => {
  it('geçerli lisansı kaydeder; sonra LICENSED olur, deneme bitse de', async () => {
    const svc = make({}, { msLeft: 0 })
    const text = toLicenseText(signLicense(payload(), privateKey))
    const { status, previousState } = await svc.install(text)
    expect(previousState).toBe('LOCKED')
    expect(status).toMatchObject({
      state: 'LICENSED',
      customer: 'Örnek Ticaret',
      licenseNo: 'L-0001'
    })
    expect(existsSync(join(dir, 'lisans.lisans'))).toBe(true)
    // Yeniden açılışta (yeni servis nesnesi) kayıtlı dosyadan doğrulanır.
    expect((await make({}, { msLeft: 0 }).getStatus()).state).toBe('LICENSED')
  })

  it('JSON dosya içeriğini de kabul eder', async () => {
    const lic = signLicense(payload(), privateKey)
    const { status } = await make().install(JSON.stringify(lic, null, 2))
    expect(status.state).toBe('LICENSED')
  })

  it('başka bilgisayara ait lisansı nedeniyle reddeder, hiçbir şey yazmaz', async () => {
    const svc = make({}, { msLeft: 0 })
    const lic = signLicense(payload({ bilgisayarKimligi: OTHER }), privateKey)
    await expect(svc.install(toLicenseText(lic))).rejects.toThrow(/başka bir bilgisayar/)
    expect(existsSync(join(dir, 'lisans.lisans'))).toBe(false)
    expect((await svc.getStatus()).state).toBe('LOCKED')
  })

  it('bozuk metni, değiştirilmiş lisansı ve başka ana sürümü reddeder', async () => {
    const svc = make()
    await expect(svc.install('anlamsız metin')).rejects.toThrow(/okunamadı|bozuk/)
    const lic = signLicense(payload(), privateKey)
    await expect(svc.install(JSON.stringify({ ...lic, musteri: 'Başkası' }))).rejects.toThrow(
      /imza/
    )
    await expect(
      svc.install(toLicenseText(signLicense(payload({ anaSurum: 2 }), privateKey)))
    ).rejects.toThrow(/sürümünü kapsamıyor/)
  })

  it('geçersiz lisans önceki geçerli lisansın üstüne yazılmaz', async () => {
    const svc = make()
    await svc.install(toLicenseText(signLicense(payload(), privateKey)))
    const before = readFileSync(join(dir, 'lisans.lisans'), 'utf8')
    await expect(svc.install('bozuk')).rejects.toThrow()
    expect(readFileSync(join(dir, 'lisans.lisans'), 'utf8')).toBe(before)
  })

  it('denetim kapalıyken lisans kabul etmez', async () => {
    await expect(make({ enforced: false }).install('x')).rejects.toThrow(/kapalı/)
  })

  it('diskteki bozuk ya da başka bilgisayara ait lisans durumda nedenle görünür', async () => {
    writeFileSync(
      join(dir, 'lisans.lisans'),
      JSON.stringify(signLicense(payload({ bilgisayarKimligi: OTHER }), privateKey))
    )
    const status = await make({}, { msLeft: 0 }).getStatus()
    expect(status.state).toBe('LOCKED')
    expect(status.problem).toMatch(/Kayıtlı lisans geçerli değil.*başka bir bilgisayar/)
  })

  it('açık anahtar yokken (anahtar henüz üretilmedi) hiçbir lisans geçmez', async () => {
    const svc = make({ publicKeyPem: null })
    await expect(svc.install(toLicenseText(signLicense(payload(), privateKey)))).rejects.toThrow(
      /lisans doğrulayamıyor/
    )
  })
})
