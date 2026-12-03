import { z } from 'zod'

export const googleConnectResponseSchema = z.object({
  status: z.literal('connected'),
  /** Google yenileme belirteci verdi mi (vermezse bağlantı erişim belirtecinin süresiyle sınırlı kalır). */
  hasRefreshToken: z.boolean()
})

export const googleEnableMailResponseSchema = z.object({ mailAllowed: z.literal(true) })

export const googleCancelConnectResponseSchema = z.object({ cancelled: z.boolean() })

export const GOOGLE_CONNECTION_STATES = [
  'disabled',
  'unavailable',
  'disconnected',
  'connected',
  'reconnect-required'
] as const

export const googleStatusResponseSchema = z.object({
  /**
   * disabled: istemci kimliği/sırrı yok; unavailable: bu bilgisayarda güvenli saklama yok;
   * reconnect-required: izin geri alınmış veya kayıt okunamadı.
   */
  state: z.enum(GOOGLE_CONNECTION_STATES),
  /** Bağlantının kurulduğu an (UTC ISO); bağlı değilse null. */
  connectedAt: z.string().nullable(),
  /** Bağlı hesaptan e-posta gönderme (`gmail.send`) izni verilmiş mi. */
  mailAllowed: z.boolean()
})

export const googleDisconnectResponseSchema = z.object({
  state: z.literal('disconnected'),
  /** İzin Google'da da iptal edildi mi (internet yoksa false; yerel kayıt yine silinir). */
  revokedAtGoogle: z.boolean()
})
