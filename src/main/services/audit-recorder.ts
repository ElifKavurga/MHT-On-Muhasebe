import type Database from 'better-sqlite3'
import { AuditLogWriter } from '../repositories/audit-log-writer'

export const MAX_DETAILS_LENGTH = 500
export const REDACTED = '[gizlendi]'

/** Değeri gizlenecek anahtar adları (parola, kurtarma kodu, hash, belirteç, anahtar). */
const SENSITIVE_KEY = /pass|parola|şifre|sifre|secret|token|recovery|kurtarma|hash|apikey|api_key/i
/** `MHT-XXXX-XXXX-XXXX` biçimindeki kurtarma kodu. */
const RECOVERY_CODE = /\bMHT[-\s]?[A-Z0-9]{4}[-\s]?[A-Z0-9]{4}[-\s]?[A-Z0-9]{4}\b/gi
/** bcrypt hash'i. */
const BCRYPT_HASH = /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g
/** `parola: değer`, `password=değer` gibi anahtar-değer parçaları. */
const KEY_VALUE =
  /((?:pass(?:word)?|parola|şifre|sifre|secret|token|recovery[\w-]*|kurtarma[\w ]*?)\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi

export type AuditDetails = string | Record<string, unknown> | null | undefined

/** Metindeki hassas parçaları maskeler ve uzunluğu sınırlar. */
export function sanitizeText(text: string): string {
  const masked = text
    .replace(BCRYPT_HASH, REDACTED)
    .replace(RECOVERY_CODE, REDACTED)
    .replace(KEY_VALUE, `$1${REDACTED}`)
  return masked.length > MAX_DETAILS_LENGTH ? `${masked.slice(0, MAX_DETAILS_LENGTH - 1)}…` : masked
}

function sanitizeValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY.test(key)) return REDACTED
  if (typeof value === 'string') return sanitizeText(value)
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitizeValue(k, v)]))
  }
  return value
}

/** Ayrıntıyı güvenli metne çevirir: nesnede hassas anahtarlar, metinde hassas parçalar maskelenir. */
export function sanitizeDetails(details: AuditDetails): string | null {
  if (details === null || details === undefined) return null
  if (typeof details === 'string') return details === '' ? null : sanitizeText(details)
  const clean = Object.fromEntries(
    Object.entries(details).map(([k, v]) => [k, sanitizeValue(k, v)])
  )
  return sanitizeText(JSON.stringify(clean))
}

export interface RecordActionInput {
  userId?: number | null
  action: string
  entityType?: string | null
  entityId?: string | number | null
  details?: AuditDetails
}

/**
 * Denetim kaydı yazar. Ayrıntılar yazılmadan önce temizlenir; ham parola, hash veya kurtarma
 * kodu kayda giremez. IP adresi tutulmaz: uygulama tek bilgisayarlı ve çevrimdışıdır.
 */
export class AuditRecorder {
  private readonly writer: AuditLogWriter

  constructor(db: Database.Database, writer = new AuditLogWriter(db)) {
    this.writer = writer
  }

  recordAction(input: RecordActionInput): void {
    this.writer.insert({
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId:
        input.entityId === undefined || input.entityId === null ? null : String(input.entityId),
      details: sanitizeDetails(input.details)
    })
  }
}
