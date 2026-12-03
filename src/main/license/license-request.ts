import { DEVELOPER_EMAIL } from '@shared/constants/app'

/** Lisans isteklerinin gittiği geliştirici adresi (gizli değil; CLAUDE.md kural 7). */
export const LICENSE_REQUEST_EMAIL = DEVELOPER_EMAIL
export const LICENSE_REQUEST_SUBJECT = 'MHT Ön Muhasebe lisans isteği'
const MAX_TITLE_LENGTH = 120

/** Kullanıcının yazdığı unvanı tek satıra indirir: denetim karakterleri ve satır sonları boşluk olur. */
export function cleanCompanyTitle(raw: string): string {
  const flat = Array.from(raw, (ch) => {
    const code = ch.codePointAt(0) ?? 0
    return code < 0x20 || code === 0x7f ? ' ' : ch
  }).join('')
  return flat.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH)
}

export interface LicenseRequestInfo {
  machineId: string
  companyTitle: string
  appVersion: string
}

/**
 * Lisans isteği e-posta taslağı (mailto). Yalnızca bilgisayar kimliği, firma unvanı ve uygulama
 * sürümü yazılır; başka kişisel veri gönderilmez. Taslağı kullanıcı kendi e-posta programından
 * gönderir; uygulama hiçbir şey göndermez.
 */
export function buildLicenseRequestMailto(info: LicenseRequestInfo): string {
  const title = cleanCompanyTitle(info.companyTitle)
  const body = [
    'Merhaba,',
    '',
    'MHT Ön Muhasebe için lisans istiyorum.',
    '',
    `Firma unvanı: ${title === '' ? '(yazılmadı)' : title}`,
    `Bilgisayar kimliği: ${info.machineId}`,
    `Uygulama sürümü: ${info.appVersion}`,
    '',
    'Teşekkürler.'
  ].join('\r\n')
  return `mailto:${LICENSE_REQUEST_EMAIL}?subject=${encodeURIComponent(LICENSE_REQUEST_SUBJECT)}&body=${encodeURIComponent(body)}`
}

/** Sistemde açılmasına izin verilen tek adres türü: sabit alıcıya giden mailto. */
export function isLicenseRequestMailto(url: string): boolean {
  return url.startsWith(`mailto:${LICENSE_REQUEST_EMAIL}?`)
}
