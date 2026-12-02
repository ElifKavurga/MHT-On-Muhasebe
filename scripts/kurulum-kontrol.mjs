#!/usr/bin/env node
/**
 * Geliştirici betiği (S9-A1.7): kurulum dosyasının SHA-256 özetini ve kod imzası durumunu gösterir.
 * Dosya yalnızca okunur. İmzasız dağıtımda SHA-256, dükkânda "dosya bozulmadı/değişmedi" kontrolü
 * içindir; imzalıysa ayrıca Windows imza doğrulaması gösterilir.
 *
 * Kullanım:
 *   node scripts/kurulum-kontrol.mjs [kurulum.exe] [--imza-sart] [--json]
 *   (dosya verilmezse release/ altındaki güncel sürümün kurulum dosyası)
 *   --imza-sart: imza geçerli değilse çıkış kodu 1 (imzalı sürüm yayınlarken)
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const STATUS_TEXT = {
  Valid: 'Geçerli imza',
  NotSigned: 'İmzasız',
  HashMismatch: 'İmza geçersiz: dosya imzadan sonra değişmiş',
  NotTrusted: 'İmza var ama güvenilen bir kök sertifikaya bağlanmıyor',
  UnknownError: 'İmza durumu okunamadı (dosya imzasız ya da bozuk olabilir)',
  NotSupportedFileFormat: 'Dosya biçimi imza taşıyamaz',
  Incompatible: 'İmza biçimi uyumsuz',
  Unavailable: 'İmza durumu bu bilgisayarda okunamıyor'
}

export function sha256File(path) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolveHash(hash.digest('hex').toUpperCase()))
  })
}

/** Windows Authenticode durumu; Windows dışında 'Unavailable'. Yol komuta değil ortam değişkenine konur. */
export function authenticodeStatus(path) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ status: 'Unavailable', subject: null })
  }
  const script =
    '$s = Get-AuthenticodeSignature -LiteralPath $env:MHT_KONTROL_DOSYA; ' +
    '[pscustomobject]@{ status = [string]$s.Status; subject = if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { $null } } | ConvertTo-Json -Compress'
  return new Promise((resolveStatus) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { env: { ...process.env, MHT_KONTROL_DOSYA: path }, windowsHide: true, timeout: 60_000 },
      (err, stdout) => {
        if (err) return resolveStatus({ status: 'Unavailable', subject: null })
        try {
          const parsed = JSON.parse(stdout)
          resolveStatus({ status: String(parsed.status), subject: parsed.subject ?? null })
        } catch {
          resolveStatus({ status: 'Unavailable', subject: null })
        }
      }
    )
  })
}

/** release/ altında package.json sürümüne ait kurulum dosyası. */
export function defaultInstaller() {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  return join(root, 'release', `MHT-On-Muhasebe-Kurulum-${version}.exe`)
}

export async function inspect(path) {
  const { size } = statSync(path)
  const [sha256, signature] = await Promise.all([sha256File(path), authenticodeStatus(path)])
  return {
    dosya: path,
    boyutMB: Number((size / 1024 / 1024).toFixed(1)),
    sha256,
    imza: signature.status,
    imzaAciklama: STATUS_TEXT[signature.status] ?? signature.status,
    imzalayan: signature.subject,
    imzali: signature.status === 'Valid'
  }
}

async function main() {
  const args = process.argv.slice(2)
  const requireSigned = args.includes('--imza-sart')
  const asJson = args.includes('--json')
  const file = resolve(args.find((a) => !a.startsWith('--')) ?? defaultInstaller())
  if (!existsSync(file)) {
    throw new Error(`Kurulum dosyası yok: ${file}. Önce "npm run dist" çalıştırın.`)
  }
  const info = await inspect(file)
  if (asJson) {
    console.log(JSON.stringify(info, null, 2))
  } else {
    console.log(`Dosya:   ${info.dosya}`)
    console.log(`Boyut:   ${String(info.boyutMB)} MB`)
    console.log(`SHA-256: ${info.sha256}`)
    console.log(`İmza:    ${info.imzaAciklama}${info.imzalayan ? ` (${info.imzalayan})` : ''}`)
    if (!info.imzali) {
      console.log(
        'Not: imzasız dosyada Windows SmartScreen uyarısı çıkar; dükkânda SHA-256 ile karşılaştırın (docs/KOD_IMZALAMA.md).'
      )
    }
  }
  if (requireSigned && !info.imzali) process.exit(1)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Hata: ${err.message}`)
    process.exit(1)
  })
}
