import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseLicenseText, verifyLicense } from './license-format'
import { deriveMachineId } from './machine-id'

/** S9-A1.6: lisans üretici (`tools/lisans/lisans-uret.mjs`); çıktı uygulamanın doğrulamasıyla sınanır. */

const ROOT = resolve(__dirname, '../../..')
const KEY_TOOL = join(ROOT, 'tools/lisans/anahtar.mjs')
const TOOL = join(ROOT, 'tools/lisans/lisans-uret.mjs')
const PASSPHRASE = 'uretici-test-parolasi-1'
const MACHINE_A = deriveMachineId('guid-musteri-a')
const MACHINE_B = deriveMachineId('guid-musteri-b')

let dir: string
let tsFile: string
let env: Record<string, string>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-uretici-'))
  tsFile = join(dir, 'license-public-key.ts')
  copyFileSync(join(__dirname, 'license-public-key.ts'), tsFile)
  writeFileSync(tsFile, readFileSync(tsFile, 'utf8').replace(/= .*$/m, '= null'))
  env = {
    ...(process.env as Record<string, string>),
    MHT_LISANS_PAROLA: PASSPHRASE,
    MHT_LISANS_ANAHTAR: join(dir, 'anahtar', 'lisans-gizli.lisans-anahtar'),
    MHT_LISANS_KAYIT: join(dir, 'lisans-kayit.json'),
    MHT_LISANS_CIKTI: join(dir, 'uretilenler'),
    MHT_LISANS_ACIK_TS: tsFile
  }
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function generateKey(): void {
  execFileSync(
    process.execPath,
    [KEY_TOOL, 'uret', '--anahtar-klasoru', join(dir, 'anahtar'), '--acik-anahtar-ts', tsFile],
    { env, stdio: 'pipe' }
  )
}

function embeddedPem(): string {
  const m = /= ("(?:[^"\\]|\\.)*")/.exec(readFileSync(tsFile, 'utf8'))
  if (!m?.[1]) throw new Error('gömülü anahtar yok')
  return JSON.parse(m[1]) as string
}

function run(args: string[], overrides: Record<string, string> = {}) {
  try {
    const stdout = execFileSync(process.execPath, [TOOL, ...args], {
      env: { ...env, ...overrides },
      encoding: 'utf8',
      stdio: 'pipe'
    })
    return { status: 0, stdout, stderr: '' }
  } catch (err) {
    const e = err as { status: number; stdout: string; stderr: string }
    return { status: e.status, stdout: e.stdout, stderr: e.stderr }
  }
}

const verify = (text: string, machineId: string, appVersion = '1.0.0') =>
  verifyLicense(text, { publicKeyPem: embeddedPem(), machineId, appVersion })

describe('lisans-uret.mjs', () => {
  it('uygulamanın doğrulamasından geçen lisans üretir (JSON dosyası ve yapıştırma metni)', () => {
    generateKey()
    const res = run([MACHINE_A, 'Örnek Ticaret Ltd. Şti.'])
    expect(res.status).toBe(0)
    expect(res.stdout).not.toContain(PASSPHRASE)
    const text = /(MHT-LIS\.\S+)/.exec(res.stdout)?.[1] ?? ''
    expect(verify(text, MACHINE_A)).toMatchObject({ ok: true })
    const file = join(dir, 'uretilenler', 'L-0001.lisans')
    expect(existsSync(file)).toBe(true)
    const fromFile = verify(readFileSync(file, 'utf8'), MACHINE_A)
    expect(fromFile.ok && fromFile.license.musteri).toBe('Örnek Ticaret Ltd. Şti.')
    expect(parseLicenseText(text)?.lisansNo).toBe('L-0001')
  })

  it('başka bilgisayarda ve başka ana sürümde geçmez', () => {
    generateKey()
    const text = /(MHT-LIS\.\S+)/.exec(run([MACHINE_A, 'Müşteri A']).stdout)?.[1] ?? ''
    expect(verify(text, MACHINE_B)).toMatchObject({ ok: false, code: 'WRONG_MACHINE' })
    expect(verify(text, MACHINE_A, '2.0.0')).toMatchObject({ ok: false, code: 'WRONG_MAJOR' })
  })

  it('--ana-surum ile 0.x sürümleri için de üretir', () => {
    generateKey()
    const text =
      /(MHT-LIS\.\S+)/.exec(run([MACHINE_A, 'Pilot', '--ana-surum', '0']).stdout)?.[1] ?? ''
    expect(verify(text, MACHINE_A, '0.1.0').ok).toBe(true)
  })

  it('bozulmuş imzayı uygulama reddeder', () => {
    generateKey()
    const text = /(MHT-LIS\.\S+)/.exec(run([MACHINE_A, 'Müşteri A']).stdout)?.[1] ?? ''
    const license = parseLicenseText(text)
    expect(license).not.toBeNull()
    const bad = {
      ...license,
      // İlk karakter değiştirilir: base64url'de son karakterin bitlerinin çoğu kullanılmaz,
      // onu değiştirmek bazen aynı imzayı verir.
      imza: (license?.imza ?? '').replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))
    }
    expect(verify(JSON.stringify(bad), MACHINE_A)).toMatchObject({ code: 'BAD_SIGNATURE' })
    expect(verify(JSON.stringify({ ...license, musteri: 'Başkası' }), MACHINE_A)).toMatchObject({
      code: 'BAD_SIGNATURE'
    })
  })

  it('her üretim kayda yazılır; numara artar, gizli bilgi yazılmaz', () => {
    generateKey()
    run([MACHINE_A, 'Müşteri A'])
    run([MACHINE_B, 'Müşteri B'])
    const raw = readFileSync(join(dir, 'lisans-kayit.json'), 'utf8')
    const records = JSON.parse(raw) as { lisansNo: string; musteri: string; imza?: string }[]
    expect(records.map((r) => r.lisansNo)).toEqual(['L-0001', 'L-0002'])
    expect(records[1]?.musteri).toBe('Müşteri B')
    expect(raw).not.toContain(PASSPHRASE)
    expect(raw).not.toContain('PRIVATE KEY')
    expect(records[0]?.imza).toBeUndefined()
  })

  it('aynı bilgisayara ikinci üretim engellenmez ama önceki lisansla işaretlenir', () => {
    generateKey()
    run([MACHINE_A, 'Müşteri A'])
    const again = run([MACHINE_A, 'Müşteri A'])
    expect(again.status).toBe(0)
    expect(again.stdout).toMatch(/daha önce L-0001/)
    const records = JSON.parse(readFileSync(join(dir, 'lisans-kayit.json'), 'utf8')) as {
      oncekiLisans?: string
    }[]
    expect(records[1]?.oncekiLisans).toBe('L-0001')
  })

  it('yanlış parolada, geçersiz kimlikte ve kısa adda hiçbir şey yazmaz', () => {
    generateKey()
    expect(run([MACHINE_A, 'Müşteri'], { MHT_LISANS_PAROLA: 'yanlis-parola-123' }).stderr).toMatch(
      /Parola yanlış/
    )
    expect(run(['MHT-AAAAA', 'Müşteri']).stderr).toMatch(/kimliği geçersiz/)
    expect(run([MACHINE_A, 'A']).stderr).toMatch(/en az 2 karakter/)
    expect(existsSync(join(dir, 'lisans-kayit.json'))).toBe(false)
    expect(existsSync(join(dir, 'uretilenler'))).toBe(false)
  })

  it('anahtar yoksa ya da gömülü açık anahtarla eşleşmiyorsa lisans vermez', () => {
    expect(run([MACHINE_A, 'Müşteri']).stderr).toMatch(/Gizli anahtar dosyası yok/)
    generateKey()
    // Uygulamaya başka bir anahtar gömülmüş gibi: eşleşmeyen çift.
    const otherTs = join(dir, 'baska.ts')
    writeFileSync(
      otherTs,
      readFileSync(join(__dirname, 'license-public-key.ts'), 'utf8').replace(/= .*$/m, '= null')
    )
    execFileSync(
      process.execPath,
      [
        KEY_TOOL,
        'uret',
        '--anahtar-klasoru',
        join(dir, 'baska-anahtar'),
        '--acik-anahtar-ts',
        otherTs
      ],
      { env, stdio: 'pipe' }
    )
    const res = run([MACHINE_A, 'Müşteri'], { MHT_LISANS_ACIK_TS: otherTs })
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/eşleşmiyor/)
    expect(existsSync(join(dir, 'lisans-kayit.json'))).toBe(false)
  })

  it('uygulamaya anahtar gömülmemişse üretmez', () => {
    generateKey()
    writeFileSync(tsFile, readFileSync(tsFile, 'utf8').replace(/= .*$/m, '= null'))
    expect(run([MACHINE_A, 'Müşteri']).stderr).toMatch(/gömülü açık anahtar yok/)
  })

  it('bozuk kayıt dosyasının üstüne yazmaz', () => {
    generateKey()
    writeFileSync(join(dir, 'lisans-kayit.json'), '{bozuk')
    const res = run([MACHINE_A, 'Müşteri'])
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/okunamadı veya bozuk/)
    expect(readFileSync(join(dir, 'lisans-kayit.json'), 'utf8')).toBe('{bozuk')
    expect(existsSync(join(dir, 'uretilenler'))).toBe(false)
  })

  it('kimlik küçük harf ve tiresiz yazılsa da kabul edilir', () => {
    generateKey()
    const loose = MACHINE_A.toLowerCase().replace(/-/g, '')
    const text = /(MHT-LIS\.\S+)/.exec(run([loose, 'Müşteri']).stdout)?.[1] ?? ''
    expect(verify(text, MACHINE_A).ok).toBe(true)
  })
})
