/** Yalnızca uygulamanın oluşturduğu dosyalara erişim (hassas olmayan kapsam). */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/** Google OAuth Desktop istemci kimliği biçimi: `<proje numarası>-<kod>.apps.googleusercontent.com`. */
const CLIENT_ID_PATTERN = /^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/

export type GoogleConfig =
  | { enabled: true; clientId: string; scopes: readonly string[] }
  | { enabled: false; reason: 'missing' | 'invalid' }

/**
 * İstemci kimliğini doğrular. Boş veya biçimsizse Google özellikleri kapalıdır ve uygulama
 * Drive olmadan tam çalışır (CLAUDE.md kural 7, NFR-11). İstemci sırrı burada yer almaz.
 */
export function parseGoogleConfig(rawClientId: string | undefined): GoogleConfig {
  const clientId = rawClientId?.trim() ?? ''
  if (clientId === '') return { enabled: false, reason: 'missing' }
  if (!CLIENT_ID_PATTERN.test(clientId)) return { enabled: false, reason: 'invalid' }
  return { enabled: true, clientId, scopes: [DRIVE_FILE_SCOPE] }
}

/** Derleme zamanında `.env` dosyasından gömülen istemci kimliğiyle yapılandırma. */
export function getGoogleConfig(): GoogleConfig {
  return parseGoogleConfig(import.meta.env.MAIN_VITE_GOOGLE_CLIENT_ID)
}

/** Günlüğe yazılacak durum metni; kimliğin kendisi yazılmaz. */
export function describeGoogleConfig(config: GoogleConfig): string {
  if (config.enabled) return 'Google Drive bağlantısı yapılandırılmış'
  return config.reason === 'missing'
    ? 'Google Drive bağlantısı kapalı: istemci kimliği tanımlı değil'
    : 'Google Drive bağlantısı kapalı: istemci kimliğinin biçimi geçersiz'
}
