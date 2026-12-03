#!/usr/bin/env node
/**
 * Geliştirici aracı (S9-A1.3): lisans anahtar çifti üretir ve yedekten doğrular.
 * Ana pakete girmez (electron-builder yalnızca `out/**` paketler). Gizli anahtar yalnızca bu
 * bilgisayarda, parolayla şifreli dosyada durur; depoya ve Drive'a girmez (.gitignore).
 *
 * Kullanım:
 *   node tools/lisans/anahtar.mjs uret
 *       Ed25519 çifti üretir. Gizli anahtarı parolayla şifreleyip tools/lisans/anahtar/ altına yazar,
 *       açık anahtarı src/main/license/license-public-key.ts içine gömer. Var olan anahtarın üstüne yazmaz.
 *   node tools/lisans/anahtar.mjs dogrula <gizli-anahtar-dosyası>
 *       Parolayla açar, gömülü açık anahtarla imza dener. Yedekten geri yükleme denemesi budur.
 *
 * Parola komut satırına yazılmaz; sorulur (yazarken görünmez). Yalnızca testler için
 * MHT_LISANS_PAROLA ortam değişkeni de okunur.
 * Seçenekler (testler için): --anahtar-klasoru <klasör>  --acik-anahtar-ts <dosya>
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify
} from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')

export const SECRET_FILE_NAME = 'lisans-gizli.lisans-anahtar'
export const PUBLIC_FILE_NAME = 'acik-anahtar.pem'
export const MIN_PASSPHRASE_LENGTH = 12
const TEST_MESSAGE = Buffer.from('MHT-LICENSE-KEY-CHECK', 'utf8')
const PUBLIC_TS_PATTERN = /export const LICENSE_PUBLIC_KEY_PEM: string \| null =[\s\S]*$/

/** Açık anahtarın kısa parmak izi (gizli değil; iki kopyanın aynı anahtar olduğunu görmek için). */
export function fingerprint(publicKeyPem) {
  const der = createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' })
  const hex = createHash('sha256').update(der).digest('hex').toUpperCase()
  return hex.slice(0, 16).replace(/(.{4})(?=.)/g, '$1-')
}

/** Parola kuralı: en az 12 karakter. Kural ihlalinde açıklama, uygunsa null. */
export function passphraseProblem(passphrase) {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return `Parola en az ${MIN_PASSPHRASE_LENGTH} karakter olmalı.`
  }
  return null
}

/** Ed25519 çifti üretir; gizli anahtar parolayla şifrelenmiş PKCS#8 PEM, açık anahtar SPKI PEM. */
export function generateKeyFiles(passphrase) {
  const problem = passphraseProblem(passphrase)
  if (problem) throw new Error(problem)
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  return {
    secretPem: privateKey.export({
      type: 'pkcs8',
      format: 'pem',
      cipher: 'aes-256-cbc',
      passphrase
    }),
    publicPem: publicKey.export({ type: 'spki', format: 'pem' })
  }
}

/** Gömülü açık anahtar dosyasının yeni içeriği. */
export function publicKeyModule(source, publicPem) {
  if (!PUBLIC_TS_PATTERN.test(source))
    throw new Error('license-public-key.ts beklenen biçimde değil.')
  const literal = JSON.stringify(publicPem)
  return source.replace(
    PUBLIC_TS_PATTERN,
    `export const LICENSE_PUBLIC_KEY_PEM: string | null = ${literal}\n`
  )
}

/** Şifreli gizli anahtarı parolayla açar ve gömülü açık anahtarla bir imza dener. */
export function checkSecretKey(secretPem, passphrase, publicPem) {
  let key
  try {
    key = createPrivateKey({ key: secretPem, format: 'pem', passphrase })
  } catch {
    return { ok: false, reason: 'Parola yanlış ya da dosya bozuk.' }
  }
  const signature = sign(null, TEST_MESSAGE, key)
  if (!verify(null, TEST_MESSAGE, createPublicKey(publicPem), signature)) {
    return { ok: false, reason: 'Anahtar, uygulamaya gömülü açık anahtarla eşleşmiyor.' }
  }
  return { ok: true }
}

/**
 * Yazılanı göstermeden satır okur. readline'a yazdıklarını atan bir çıktı verilir: silme tuşunda
 * satırı yeniden çizse de parola ekrana düşmez. Soru gerçek çıktıya bir kez yazılır.
 */
export function askHidden(question, input = process.stdin, output = process.stdout) {
  return new Promise((resolveAnswer) => {
    const muted = new Writable({ write: (_chunk, _encoding, done) => done() })
    const rl = createInterface({ input, output: muted, terminal: true })
    output.write(question)
    rl.question('', (answer) => {
      rl.close()
      output.write('\n')
      resolveAnswer(answer)
    })
  })
}

export async function readPassphrase(confirm) {
  if (process.env.MHT_LISANS_PAROLA) return process.env.MHT_LISANS_PAROLA
  const first = await askHidden('Gizli anahtar parolası: ')
  if (!confirm) return first
  const problem = passphraseProblem(first)
  if (problem) throw new Error(problem)
  if ((await askHidden('Parolayı tekrar yazın: ')) !== first)
    throw new Error('Parolalar aynı değil.')
  return first
}

function option(args, name, fallback) {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? resolve(args[i + 1]) : fallback
}

export function publicPemFrom(source) {
  const m = /LICENSE_PUBLIC_KEY_PEM: string \| null =\s*("(?:[^"\\]|\\.)*")/.exec(source)
  return m ? JSON.parse(m[1]) : null
}

async function generate(args) {
  const keyDir = option(args, '--anahtar-klasoru', join(here, 'anahtar'))
  const tsFile = option(
    args,
    '--acik-anahtar-ts',
    join(root, 'src/main/license/license-public-key.ts')
  )
  const secretFile = join(keyDir, SECRET_FILE_NAME)
  const source = readFileSync(tsFile, 'utf8')
  if (existsSync(secretFile) || publicPemFrom(source)) {
    throw new Error(
      'Anahtar zaten var; üstüne yazılmaz. Üstüne yazmak eski lisansları geçersiz kılar (docs/LISANS_ANAHTAR_YEDEKLEME.md).'
    )
  }
  const passphrase = await readPassphrase(true)
  const { secretPem, publicPem } = generateKeyFiles(passphrase)
  mkdirSync(keyDir, { recursive: true })
  writeFileSync(secretFile, secretPem, { mode: 0o600, flag: 'wx' })
  writeFileSync(join(keyDir, PUBLIC_FILE_NAME), publicPem, { flag: 'wx' })
  writeFileSync(tsFile, publicKeyModule(source, publicPem))
  console.log(`Gizli anahtar (şifreli): ${secretFile}`)
  console.log(`Açık anahtar gömüldü:    ${tsFile}`)
  console.log(`Açık anahtar parmak izi: ${fingerprint(publicPem)}`)
  console.log(
    'Şimdi gizli anahtar dosyasını ve parolayı iki ayrı yere yedekleyin, sonra "dogrula" ile deneyin.'
  )
}

async function check(args) {
  const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--acik-anahtar-ts')
  if (!file) throw new Error('Kullanım: anahtar.mjs dogrula <gizli-anahtar-dosyası>')
  const tsFile = option(
    args,
    '--acik-anahtar-ts',
    join(root, 'src/main/license/license-public-key.ts')
  )
  const publicPem = publicPemFrom(readFileSync(tsFile, 'utf8'))
  if (!publicPem) throw new Error('Uygulamada gömülü açık anahtar yok; önce "uret" çalıştırın.')
  const result = checkSecretKey(
    readFileSync(resolve(file), 'utf8'),
    await readPassphrase(false),
    publicPem
  )
  if (!result.ok) throw new Error(result.reason)
  console.log(
    `Tamam: anahtar açıldı ve gömülü açık anahtarla eşleşiyor (${fingerprint(publicPem)}).`
  )
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'uret') await generate(args)
  else if (command === 'dogrula') await check(args)
  else throw new Error('Komut: uret | dogrula <gizli-anahtar-dosyası>')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Hata: ${err.message}`)
    process.exit(1)
  })
}
