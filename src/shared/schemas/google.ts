import { z } from 'zod'

export const googleConnectResponseSchema = z.object({
  status: z.literal('connected'),
  /** Google yenileme belirteci verdi mi (vermezse bağlantı erişim belirtecinin süresiyle sınırlı kalır). */
  hasRefreshToken: z.boolean()
})

export const googleCancelConnectResponseSchema = z.object({ cancelled: z.boolean() })
