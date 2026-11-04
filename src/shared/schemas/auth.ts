import { z } from 'zod'

/**
 * Giriş isteği. Kayıt sırasındaki uzunluk kuralları burada uygulanmaz; yalnızca boş olmaması
 * istenir, böylece giriş ekranı parola politikasını ele vermez.
 */
export const loginRequestSchema = z.strictObject({
  username: z.string().trim().min(1, 'Kullanıcı adını girin'),
  password: z.string().min(1, 'Parolayı girin')
})

export const sessionInfoSchema = z.object({
  username: z.string(),
  /** Oturumun başladığı an (UTC ISO 8601). */
  startedAt: z.string()
})

export const authStatusSchema = z.object({
  /** Etkin oturum yoksa `null`. */
  session: sessionInfoSchema.nullable()
})

export type LoginRequest = z.input<typeof loginRequestSchema>
export type SessionInfo = z.output<typeof sessionInfoSchema>
export type AuthStatus = z.output<typeof authStatusSchema>

export const EMPTY_LOGIN_FORM: LoginRequest = { username: '', password: '' }
