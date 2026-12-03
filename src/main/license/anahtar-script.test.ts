import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { signLicense, verifyLicense } from './license-format'
import { deriveMachineId } from './machine-id'
import { createPrivateKey } from 'node:crypto'

/** S9-A1.3: anahtar üretme ve yedekten doğrulama aracı (`tools/lisans/anahtar.mjs`). */

const SCRIPT = resolve(__dirname, '../../../tools/lisans/anahtar.mjs')
const REAL_TS = resolve(__dirname, 'license-public-key.ts')
const PASSPHRASE = 'deneme-parolasi-12345'

let dir: string
let tsFile: string
let keyDir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-anahtar-'))
  tsFile = join(dir, 'license-public-key.ts')
  keyDir = join(dir, 'anahtar')
  // Gerçek dosyanın kopyası; gerçek dosya ve gerçek anahtar klasörü testte değişmez.
  copyFileSync(REAL_TS, tsFile)
  writeFileSync(tsFile, readFileSync(tsFile, 'utf8').replace(/= .*$/m, '= null'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function run(
  args: string[],
  passphrase = PASSPHRASE
): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, ...args, '--anahtar-klasoru', keyDir, '--acik-anahtar-ts', tsFile],
      { encoding: 'utf8', env: { ...process.env, MHT_LISANS_PAROLA: passphrase }, stdio: 'pipe' }
    )
    return { status: 0, stdout, stderr: '' }
  } catch (err) {
    const e = err as { status: number; stdout: string; stderr: string }
    return { status: e.status, stdout: e.stdout, stderr: e.stderr }
  }
}

function embeddedPem(): string {
  const m = /= ("(?:[^"\\]|\\.)*")/.exec(readFileSync(tsFile, 'utf8'))
  if (!m?.[1]) throw new Error('gömülü anahtar yok')
  return JSON.parse(m[1]) as string
}

describe('anahtar.mjs uret', () => {
  it('şifreli gizli anahtar yazar, açık anahtarı gömer; gömülü anahtarla lisans doğrulanır', () => {
    const res = run(['uret'])
    expect(res.status).toBe(0)
    const secretFile = join(keyDir, 'lisans-gizli.lisans-anahtar')
    const secret = readFileSync(secretFile, 'utf8')
    expect(secret).toContain('BEGIN ENCRYPTED PRIVATE KEY')
    expect(secret).not.toContain(PASSPHRASE)
    expect(res.stdout).not.toContain(PASSPHRASE)
    expect(existsSync(join(keyDir, 'acik-anahtar.pem'))).toBe(true)

    // Gerçek akış: şifreli dosyayı parolayla aç, imzala; uygulamadaki doğrulama gömülü anahtarla kabul etsin.
    const key = createPrivateKey({ key: secret, format: 'pem', passphrase: PASSPHRASE })
    const machineId = deriveMachineId('guid-1')
    const lic = signLicense(
      {
        v: 1,
        lisansNo: 'L-1',
        bilgisayarKimligi: machineId,
        musteri: 'Deneme',
        anaSurum: 1,
        verilis: '2026-12-02'
      },
      key
    )
    expect(
      verifyLicense(lic, { publicKeyPem: embeddedPem(), machineId, appVersion: '1.0.0' }).ok
    ).toBe(true)
  })

  it('var olan anahtarın üstüne yazmaz', () => {
    expect(run(['uret']).status).toBe(0)
    const before = readFileSync(join(keyDir, 'lisans-gizli.lisans-anahtar'), 'utf8')
    const again = run(['uret'])
    expect(again.status).toBe(1)
    expect(again.stderr).toMatch(/zaten var/)
    expect(readFileSync(join(keyDir, 'lisans-gizli.lisans-anahtar'), 'utf8')).toBe(before)
  })

  it('kısa parolayı reddeder ve hiçbir dosya yazmaz', () => {
    const res = run(['uret'], 'kisa')
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/en az 12/)
    expect(existsSync(keyDir)).toBe(false)
    expect(readFileSync(tsFile, 'utf8')).toContain('= null')
  })
})

describe('anahtar.mjs dogrula (yedekten geri yükleme denemesi)', () => {
  it('yedek kopya doğru parolayla açılır ve gömülü açık anahtarla eşleşir', () => {
    run(['uret'])
    const backup = join(dir, 'usb-yedek.lisans-anahtar')
    copyFileSync(join(keyDir, 'lisans-gizli.lisans-anahtar'), backup)
    const res = run(['dogrula', backup])
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/Tamam/)
  })

  it('yanlış parolayı ve bozuk dosyayı reddeder', () => {
    run(['uret'])
    const secret = join(keyDir, 'lisans-gizli.lisans-anahtar')
    expect(run(['dogrula', secret], 'yanlis-parola-1234').stderr).toMatch(/Parola yanlış/)
    const broken = join(dir, 'bozuk.lisans-anahtar')
    writeFileSync(broken, readFileSync(secret, 'utf8').slice(0, 120))
    expect(run(['dogrula', broken]).status).toBe(1)
  })

  it('başka bir anahtar çiftine ait yedeği reddeder', () => {
    run(['uret'])
    const otherDir = join(dir, 'baska')
    const otherTs = join(dir, 'baska-key.ts')
    writeFileSync(otherTs, readFileSync(REAL_TS, 'utf8').replace(/= .*$/m, '= null'))
    execFileSync(
      process.execPath,
      [SCRIPT, 'uret', '--anahtar-klasoru', otherDir, '--acik-anahtar-ts', otherTs],
      { env: { ...process.env, MHT_LISANS_PAROLA: PASSPHRASE }, stdio: 'pipe' }
    )
    const res = run(['dogrula', join(otherDir, 'lisans-gizli.lisans-anahtar')])
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/eşleşmiyor/)
  })

  it('anahtar üretilmeden doğrulamaz', () => {
    const res = run(['dogrula', join(dir, 'yok')])
    expect(res.status).toBe(1)
    expect(res.stderr).toMatch(/gömülü açık anahtar yok/)
  })
})

describe('gizli parola girişi', () => {
  it('silme ve imleç tuşlarında da yazılanı ekrana basmaz', () => {
    const code = `
      import { PassThrough } from 'node:stream'
      import { askHidden } from ${JSON.stringify(pathToFileURL(SCRIPT).href)}
      const input = new PassThrough()
      const output = new PassThrough()
      let shown = ''
      output.on('data', (d) => (shown += d))
      const answer = askHidden('Parola: ', input, output)
      for (const keys of ['gizli-sozx', '\\x7f', '\\x1b[D', '-12345', '\\r']) input.write(keys)
      console.log(JSON.stringify({ answer: await answer, shown }))
    `
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      encoding: 'utf8'
    })
    const { answer, shown } = JSON.parse(out) as { answer: string; shown: string }
    expect(answer).toBe('gizli-so-12345z')
    expect(shown).toBe('Parola: \n')
  })
})

describe('paketleme ve depo güvenliği', () => {
  const root = resolve(__dirname, '../../..')

  it('tools/ klasörü kurulum paketine girmez', () => {
    const yml = readFileSync(join(root, 'electron-builder.yml'), 'utf8')
    const filesBlock = /^files:\n((?: {2}.*\n|\n)+)/m.exec(yml)?.[1] ?? ''
    expect(filesBlock).toContain('out/**')
    expect(filesBlock).not.toMatch(/tools|anahtar|lisans/)
  })

  it('gizli anahtar dosyaları .gitignore ile dışarıda', () => {
    const ignore = readFileSync(join(root, '.gitignore'), 'utf8')
    expect(ignore).toContain('tools/lisans/anahtar/')
    expect(ignore).toContain('*.lisans-anahtar')
    expect(ignore).toContain('lisans-kayit.json')
  })
})
