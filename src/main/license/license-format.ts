import { createPublicKey, sign, verify, type KeyObject } from 'node:crypto'
import { z } from 'zod'
import { isValidMachineId, sameMachineId } from './machine-id'

/**
 * Lisans dosyası (`*.lisans`, JSON) ve tek satırlık yapıştırma metni.
 * Ed25519 imzası; uygulamada yalnızca açık anahtar bulunur (özel anahtar pakete girmez).
 */

export const LICENSE_VERSION = 1
/** Yapıştırılabilir tek satırlık metnin öneki; gövde lisans JSON'unun base64url'üdür. */
export const LICENSE_TEXT_PREFIX = 'MHT-LIS.'

const licenseSchema = z.object({
  v: z.number().int(),
  lisansNo: z.string().min(1).max(64),
  bilgisayarKimligi: z.string().min(1).max(64),
  musteri: z.string().min(1).max(200),
  anaSurum: z.number().int().min(0).max(999),
  verilis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  imza: z.string().min(1).max(200)
})

export type LicenseFile = z.infer<typeof licenseSchema>
export type LicensePayload = Omit<LicenseFile, 'imza'>

export type LicenseErrorCode =
  | 'NO_PUBLIC_KEY'
  | 'MALFORMED'
  | 'UNSUPPORTED_VERSION'
  | 'BAD_SIGNATURE'
  | 'WRONG_MACHINE'
  | 'WRONG_MAJOR'

export type LicenseCheck =
  { ok: true; license: LicenseFile } | { ok: false; code: LicenseErrorCode; message: string }

const MESSAGES: Record<LicenseErrorCode, string> = {
  NO_PUBLIC_KEY: 'Bu kurulum lisans doğrulayamıyor. Geliştiriciyle iletişime geçin.',
  MALFORMED: 'Lisans dosyası okunamadı veya bozuk. Dosyayı e-postadaki haliyle yeniden seçin.',
  UNSUPPORTED_VERSION:
    'Lisans biçimi bu sürümle uyumlu değil. Güncel sürümü kurun ya da yeni lisans isteyin.',
  BAD_SIGNATURE:
    'Lisans imzası geçersiz. Dosya değişmiş olabilir; e-postadaki dosyayı yeniden kullanın.',
  WRONG_MACHINE:
    'Bu lisans başka bir bilgisayar için verilmiş. Bu bilgisayarın kimliğiyle yeni lisans isteyin.',
  WRONG_MAJOR: 'Bu lisans bu uygulama sürümünü kapsamıyor. Yeni lisans isteyin.'
}

function fail(code: LicenseErrorCode): LicenseCheck {
  return { ok: false, code, message: MESSAGES[code] }
}

/** İmzalanan bayt dizisi: alan sırası sabit, alan adı ve boşluk farkı imzayı etkilemez. */
export function canonicalPayload(p: LicensePayload): Buffer {
  return Buffer.from(
    'MHT-LICENSE\n' +
      JSON.stringify([p.v, p.lisansNo, p.bilgisayarKimligi, p.musteri, p.anaSurum, p.verilis]),
    'utf8'
  )
}

/** Verilen yükü özel anahtarla imzalayıp lisans dosyası nesnesi üretir (geliştirici aracı ve testler). */
export function signLicense(payload: LicensePayload, privateKey: KeyObject): LicenseFile {
  const imza = sign(null, canonicalPayload(payload), privateKey).toString('base64url')
  return { ...payload, imza }
}

/** Lisans dosyası içeriğini (JSON) ya da yapıştırılan tek satırlık metni ayrıştırır. */
export function parseLicenseText(text: string): LicenseFile | null {
  let raw = text.trim()
  if (raw.startsWith(LICENSE_TEXT_PREFIX)) {
    try {
      raw = Buffer.from(
        raw.slice(LICENSE_TEXT_PREFIX.length).replace(/\s+/g, ''),
        'base64url'
      ).toString('utf8')
    } catch {
      return null
    }
  }
  try {
    const parsed = licenseSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Lisans dosyasını yapıştırılabilir tek satırlık metne çevirir. */
export function toLicenseText(license: LicenseFile): string {
  return LICENSE_TEXT_PREFIX + Buffer.from(JSON.stringify(license), 'utf8').toString('base64url')
}

export interface VerifyOptions {
  /** Gömülü açık anahtar (PEM); yoksa hiçbir lisans geçerli sayılmaz. */
  publicKeyPem: string | null
  /** Bu bilgisayarın kimliği. */
  machineId: string
  /** Uygulama sürümü (ör. "1.0.3"); ana sürüm lisansın kapsadığıyla eşleşmeli. */
  appVersion: string
}

/** Uygulama sürümünün ana numarası; okunamazsa null. */
export function majorOf(version: string): number | null {
  const m = /^(\d+)\./.exec(version.trim())
  return m?.[1] ? Number(m[1]) : null
}

/**
 * Lisansı doğrular. Sıra: biçim, sürüm, imza, bilgisayar, ana sürüm.
 * İmza önce bakılır; değiştirilmiş dosya "başka bilgisayar" değil "imza geçersiz" der.
 */
export function verifyLicense(input: string | LicenseFile, opts: VerifyOptions): LicenseCheck {
  if (!opts.publicKeyPem) return fail('NO_PUBLIC_KEY')
  const license = typeof input === 'string' ? parseLicenseText(input) : input
  if (!license) return fail('MALFORMED')
  if (license.v !== LICENSE_VERSION) return fail('UNSUPPORTED_VERSION')

  let signatureOk = false
  try {
    const publicKey = createPublicKey(opts.publicKeyPem)
    const { imza, ...payload } = license
    signatureOk = verify(null, canonicalPayload(payload), publicKey, Buffer.from(imza, 'base64url'))
  } catch {
    signatureOk = false
  }
  if (!signatureOk) return fail('BAD_SIGNATURE')

  if (
    !isValidMachineId(license.bilgisayarKimligi) ||
    !sameMachineId(license.bilgisayarKimligi, opts.machineId)
  ) {
    return fail('WRONG_MACHINE')
  }
  if (majorOf(opts.appVersion) !== license.anaSurum) return fail('WRONG_MAJOR')
  return { ok: true, license }
}
