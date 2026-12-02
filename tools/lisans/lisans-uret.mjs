#!/usr/bin/env node
/**
 * Geliştirici aracı (S9-A1.6): lisans üretir. Ana pakete girmez (electron-builder yalnızca `out/**`
 * paketler). Gizli anahtarı yalnızca yerel şifreli dosyadan okur, parolayı sorar ve saklamaz.
 * Her üretim `lisans-kayit.json`a yazılır (sunucu yoktur; bu dosya yedeklenir, bkz.
 * docs/LISANS_ANAHTAR_YEDEKLEME.md).
 *
 * Kullanım:
 *   node tools/lisans/lisans-uret.mjs <bilgisayar-kimliği> "<müşteri adı>" [--ana-surum 1]
 * Küçük pencere: npm run lisans:pencere
 *
 * Biçim, uygulamadaki `src/main/license/license-format.ts` ile aynı olmalıdır; testler aracın
 * çıktısını uygulamanın doğrulamasıyla sınar.
 */
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicPemFrom, readPassphrase } from './anahtar.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')

export const LICENSE_VERSION = 1
export const DEFAULT_MAJOR = 1
export const LICENSE_TEXT_PREFIX = 'MHT-LIS.'
const MACHINE_ID_PATTERN = /^MHT[A-Z2-9]{20}$/

export const DEFAULT_PATHS = {
  secretKey: join(here, 'anahtar', 'lisans-gizli.lisans-anahtar'),
  registry: join(here, 'lisans-kayit.json'),
  outDir: join(here, 'uretilenler'),
  publicKeyTs: join(root, 'src/main/license/license-public-key.ts')
}

/** Testler için yol geçersiz kılmaları (ortam değişkenleri); üretimde varsayılan yollar kullanılır. */
export function envPaths() {
  const e = process.env
  return {
    ...(e.MHT_LISANS_ANAHTAR ? { secretKey: e.MHT_LISANS_ANAHTAR } : {}),
    ...(e.MHT_LISANS_KAYIT ? { registry: e.MHT_LISANS_KAYIT } : {}),
    ...(e.MHT_LISANS_CIKTI ? { outDir: e.MHT_LISANS_CIKTI } : {}),
    ...(e.MHT_LISANS_ACIK_TS ? { publicKeyTs: e.MHT_LISANS_ACIK_TS } : {})
  }
}

/** Tire/boşluk/küçük harf farkını kaldırır. */
export function normalizeMachineId(text) {
  return String(text)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

/** Geçerli kimliği MHT-XXXXX-XXXXX-XXXXX-XXXXX biçimine getirir; geçersizse null. */
export function formatMachineId(text) {
  const n = normalizeMachineId(text)
  if (!MACHINE_ID_PATTERN.test(n)) return null
  return `MHT-${n.slice(3, 8)}-${n.slice(8, 13)}-${n.slice(13, 18)}-${n.slice(18, 23)}`
}

/** Müşteri adı: tek satır, 2–200 karakter. */
export function cleanCustomer(raw) {
  const flat = Array.from(String(raw), (ch) => {
    const code = ch.codePointAt(0) ?? 0
    return code < 0x20 || code === 0x7f ? ' ' : ch
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (flat.length < 2) throw new Error('Müşteri adı en az 2 karakter olmalı.')
  if (flat.length > 200) throw new Error('Müşteri adı en fazla 200 karakter olmalı.')
  return flat
}

/** Şifreli gizli anahtarı parolayla açar. */
export function loadSecretKey(secretPem, passphrase) {
  try {
    return createPrivateKey({ key: secretPem, format: 'pem', passphrase })
  } catch {
    throw new Error('Parola yanlış ya da gizli anahtar dosyası bozuk.')
  }
}

/** Kayıt dosyasını okur; yoksa boş liste. Bozuksa fırlatır (üstüne yazılmaz). */
export function readRegistry(path) {
  if (!existsSync(path)) return []
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(data)) throw new Error('liste değil')
    return data
  } catch {
    throw new Error(
      'lisans-kayit.json okunamadı veya bozuk. Üstüne yazılmadı; yedekten geri yükleyin (docs/LISANS_ANAHTAR_YEDEKLEME.md).'
    )
  }
}

/** Sonraki lisans numarası: L-0001, L-0002 … (en yüksek numaranın bir fazlası). */
export function nextLicenseNo(records) {
  let max = 0
  for (const r of records) {
    const m = /^L-(\d+)$/.exec(String(r?.lisansNo ?? ''))
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `L-${String(max + 1).padStart(4, '0')}`
}

/** İmzalanan bayt dizisi; `license-format.ts` içindeki `canonicalPayload` ile aynı olmalı. */
export function canonicalPayload(p) {
  return Buffer.from(
    'MHT-LICENSE\n' +
      JSON.stringify([p.v, p.lisansNo, p.bilgisayarKimligi, p.musteri, p.anaSurum, p.verilis]),
    'utf8'
  )
}

export function toLicenseText(license) {
  return LICENSE_TEXT_PREFIX + Buffer.from(JSON.stringify(license), 'utf8').toString('base64url')
}

function writeJsonAtomic(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = `${path}.tmp`
  writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', 'utf8')
  renameSync(temp, path)
}

function dateOnly(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Parolayla açılmış özel anahtar, uygulamaya gömülü açık anahtarın karşılığı mı. */
function matchesEmbedded(privateKey, embeddedPem) {
  const derive = (key) => key.export({ type: 'spki', format: 'der' }).toString('base64')
  return derive(createPublicKey(privateKey)) === derive(createPublicKey(embeddedPem))
}

/**
 * Lisans üretir: doğrular, imzalar, kendi imzasını sınar, kaydı yazar, `.lisans` dosyasını yazar.
 * Kayıt yazılamazsa lisans verilmez (kayıtsız lisans olmaz). Aynı bilgisayara ikinci kez üretim
 * engellenmez (Windows yeniden kurulumunda kimlik değişir; aynı kimliğe yeniden gönderim olabilir)
 * ama kayıtta `oncekiLisans` ile işaretlenir.
 */
export function produceLicense({
  privateKey,
  embeddedPublicPem,
  machineId,
  customer,
  majorVersion = DEFAULT_MAJOR,
  now = new Date(),
  registryPath = DEFAULT_PATHS.registry,
  outDir = DEFAULT_PATHS.outDir
}) {
  const id = formatMachineId(machineId)
  if (!id)
    throw new Error('Bilgisayar kimliği geçersiz. MHT-XXXXX-XXXXX-XXXXX-XXXXX biçiminde olmalı.')
  const musteri = cleanCustomer(customer)
  if (!Number.isInteger(majorVersion) || majorVersion < 0 || majorVersion > 999) {
    throw new Error('Ana sürüm 0–999 arasında bir tam sayı olmalı.')
  }
  if (!embeddedPublicPem) {
    throw new Error(
      'Uygulamada gömülü açık anahtar yok; önce "npm run lisans:anahtar -- uret" çalıştırın.'
    )
  }
  if (!matchesEmbedded(privateKey, embeddedPublicPem)) {
    throw new Error(
      'Bu gizli anahtar, uygulamaya gömülü açık anahtarla eşleşmiyor; üretilen lisans çalışmazdı.'
    )
  }

  const records = readRegistry(registryPath)
  const previous = records.filter((r) => r.bilgisayarKimligi === id).at(-1)
  const payload = {
    v: LICENSE_VERSION,
    lisansNo: nextLicenseNo(records),
    bilgisayarKimligi: id,
    musteri,
    anaSurum: majorVersion,
    verilis: dateOnly(now)
  }
  const imza = sign(null, canonicalPayload(payload), privateKey).toString('base64url')
  if (
    !verify(
      null,
      canonicalPayload(payload),
      createPublicKey(privateKey),
      Buffer.from(imza, 'base64url')
    )
  ) {
    throw new Error('Üretilen imza doğrulanamadı.')
  }
  const license = { ...payload, imza }
  const record = {
    ...payload,
    olusturma: now.toISOString(),
    imzaIzi: createHash('sha256').update(imza).digest('hex').slice(0, 16),
    ...(previous ? { oncekiLisans: previous.lisansNo } : {})
  }
  writeJsonAtomic(registryPath, [...records, record])

  mkdirSync(outDir, { recursive: true })
  const file = join(outDir, `${payload.lisansNo}.lisans`)
  writeFileSync(file, JSON.stringify(license, null, 2) + '\n', 'utf8')
  return {
    license,
    text: toLicenseText(license),
    file,
    record,
    repeated: previous?.lisansNo ?? null
  }
}

/** Dosya yollarıyla üretim: gizli anahtarı okur, parolayla açar, gömülü açık anahtarı okur. */
export function produceFromFiles({ passphrase, machineId, customer, majorVersion, paths = {} }) {
  const p = { ...DEFAULT_PATHS, ...envPaths(), ...paths }
  if (!existsSync(p.secretKey)) {
    throw new Error(
      'Gizli anahtar dosyası yok. Önce "npm run lisans:anahtar -- uret" çalıştırın ya da yedekten geri yükleyin.'
    )
  }
  const privateKey = loadSecretKey(readFileSync(p.secretKey, 'utf8'), passphrase)
  return produceLicense({
    privateKey,
    embeddedPublicPem: publicPemFrom(readFileSync(p.publicKeyTs, 'utf8')),
    machineId,
    customer,
    majorVersion,
    registryPath: p.registry,
    outDir: p.outDir
  })
}

async function main() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--ana-surum')
  const major = i >= 0 ? Number(args[i + 1]) : DEFAULT_MAJOR
  const positional = args.filter((a, idx) => !a.startsWith('--') && args[idx - 1] !== '--ana-surum')
  const [machineId, customer] = positional
  if (!machineId || !customer) {
    throw new Error(
      'Kullanım: lisans-uret.mjs <bilgisayar-kimliği> "<müşteri adı>" [--ana-surum 1]'
    )
  }
  const result = produceFromFiles({
    passphrase: await readPassphrase(false),
    machineId,
    customer,
    majorVersion: major
  })
  console.log(`Lisans ${result.license.lisansNo} üretildi: ${result.license.musteri}`)
  console.log(`Dosya: ${result.file}`)
  if (result.repeated)
    console.log(`Not: bu bilgisayar için daha önce ${result.repeated} üretilmişti.`)
  console.log('Lisans metni (e-postaya yapıştırılabilir):')
  console.log(result.text)
  console.log('lisans-kayit.json güncellendi; yedeğini güncellemeyi unutmayın.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Hata: ${err.message}`)
    process.exit(1)
  })
}
