/** Yalnızca uygulamanın oluşturduğu dosyalara erişim (hassas olmayan kapsam). */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/**
 * Yalnızca e-posta göndermek; posta okunamaz (hassas kapsam, S9-A2.2). Girişte kendiliğinden
 * istenmez: kullanıcı "Hatayı bildir" penceresinde izin verirse eklenir.
 */
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'

/** Google OAuth Desktop istemci kimliği biçimi: `<proje numarası>-<kod>.apps.googleusercontent.com`. */
const CLIENT_ID_PATTERN = /^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$/
/** Masaüstü istemci sırrı (ör. `GOCSPX-…`): boşluksuz, makul uzunlukta. */
const CLIENT_SECRET_PATTERN = /^[A-Za-z0-9_-]{10,100}$/

export type GoogleConfigProblem = 'missing' | 'invalid' | 'secret-missing' | 'secret-invalid'

export type GoogleConfig =
  | { enabled: true; clientId: string; clientSecret: string; scopes: readonly string[] }
  | { enabled: false; reason: GoogleConfigProblem }

/**
 * İstemci kimliğini ve sırrını doğrular. Biri boş veya biçimsizse Google özellikleri kapalıdır ve
 * uygulama Drive olmadan tam çalışır (NFR-11).
 *
 * İstemci sırrı neden var: Google, belgesinde isteğe bağlı yazmasına rağmen Desktop istemcilerinde
 * belirteç isteğini sırsız reddediyor (S5-A4.2'de gerçek hesapla denendi). Google bu değeri masaüstü
 * uygulamaları için gizli saymaz; asıl koruma kullanıcının kendi girişi, onayı ve PKCE'dir.
 * Değer derleme zamanında `.env`'den gömülür, depoya girmez (CLAUDE.md kural 7 istisnası).
 */
export function parseGoogleConfig(
  rawClientId: string | undefined,
  rawClientSecret: string | undefined
): GoogleConfig {
  const clientId = rawClientId?.trim() ?? ''
  if (clientId === '') return { enabled: false, reason: 'missing' }
  if (!CLIENT_ID_PATTERN.test(clientId)) return { enabled: false, reason: 'invalid' }
  const clientSecret = rawClientSecret?.trim() ?? ''
  if (clientSecret === '') return { enabled: false, reason: 'secret-missing' }
  if (!CLIENT_SECRET_PATTERN.test(clientSecret)) return { enabled: false, reason: 'secret-invalid' }
  return { enabled: true, clientId, clientSecret, scopes: [DRIVE_FILE_SCOPE] }
}

/** Derleme zamanında `.env` dosyasından gömülen değerlerle yapılandırma. */
export function getGoogleConfig(): GoogleConfig {
  return parseGoogleConfig(
    import.meta.env.MAIN_VITE_GOOGLE_CLIENT_ID,
    import.meta.env.MAIN_VITE_GOOGLE_CLIENT_SECRET
  )
}

const PROBLEM_TEXT: Record<GoogleConfigProblem, string> = {
  missing: 'istemci kimliği tanımlı değil',
  invalid: 'istemci kimliğinin biçimi geçersiz',
  'secret-missing': 'istemci sırrı tanımlı değil',
  'secret-invalid': 'istemci sırrının biçimi geçersiz'
}

/** Günlüğe yazılacak durum metni; kimlik ve sır yazılmaz. */
export function describeGoogleConfig(config: GoogleConfig): string {
  if (config.enabled) return 'Google Drive bağlantısı yapılandırılmış'
  return `Google Drive bağlantısı kapalı: ${PROBLEM_TEXT[config.reason]}`
}
