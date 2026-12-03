import type { FetchLike } from './oauth-flow'

export const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
const TIMEOUT_MS = 30 * 1000

export interface PlainMail {
  to: string
  subject: string
  text: string
}

const base64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64')

/**
 * Düz metin ileti (RFC 5322). Konu ve gövde base64 ile kodlanır: Türkçe karakterler bozulmaz,
 * metindeki satır sonları başlık ekleyemez. Gönderen adresini Gmail yazar.
 */
export function buildMimeMessage({ to, subject, text }: PlainMail): string {
  if (/[\r\n]/.test(to)) throw new Error('geçersiz alıcı')
  return [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${base64(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...(base64(text).match(/.{1,76}/g) ?? [])
  ].join('\r\n')
}

export type GmailResult =
  /** `network`: yanıt alınamadı; ileti gitmiş de olabilir. */
  | { ok: true }
  | { ok: false; reason: 'unauthorized' | 'forbidden' | 'network' | 'rejected'; status?: number }

export async function sendGmail(
  mail: PlainMail,
  accessToken: string,
  fetchImpl: FetchLike = fetch
): Promise<GmailResult> {
  let response: Response
  try {
    response = await fetchImpl(GMAIL_SEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        raw: Buffer.from(buildMimeMessage(mail), 'utf8').toString('base64url')
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    return { ok: false, reason: 'network' }
  }
  if (response.ok) return { ok: true }
  const reason =
    response.status === 401 ? 'unauthorized' : response.status === 403 ? 'forbidden' : 'rejected'
  return { ok: false, reason, status: response.status }
}
