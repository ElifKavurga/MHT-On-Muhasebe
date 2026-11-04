import { z } from 'zod'

/** bcrypt yalnızca ilk 72 baytı kullanır; sessizce kırpmak yerine bunu aşan parola reddedilir. */
export const MAX_PASSWORD_BYTES = 72

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Kullanıcı adı en az 3 karakter olmalı')
  .max(32, 'Kullanıcı adı en fazla 32 karakter olmalı')
  .regex(
    /^[\p{L}\p{N}._-]+$/u,
    'Kullanıcı adı yalnızca harf, rakam, nokta, tire ve alt çizgi içerebilir'
  )

export const passwordSchema = z
  .string()
  .min(6, 'Parola en az 6 karakter olmalı')
  .refine(
    (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
    'Parola çok uzun; daha kısa bir parola seçin'
  )

/** İlk kullanıcıyı oluşturma isteği (kurulum sihirbazı adım 2). Parola kırpılmaz. */
export const initialUserSchema = z.strictObject({
  username: usernameSchema,
  password: passwordSchema
})

/** Yanıt: ham kurtarma kodu yalnızca bu yanıtta, bir kez döner; sonradan okunamaz. */
export const initialUserResultSchema = z.object({
  username: z.string(),
  recoveryCode: z.string()
})

/** Form şeması: sunucu şemasına parola tekrarı eklenir; tekrar sunucuya gönderilmez. */
export const userAccountFormSchema = z
  .strictObject({
    username: usernameSchema,
    password: passwordSchema,
    passwordConfirm: z.string()
  })
  .refine((value) => value.password === value.passwordConfirm, {
    path: ['passwordConfirm'],
    message: 'Parola tekrarı parolayla aynı olmalı'
  })

export type InitialUserInput = z.input<typeof initialUserSchema>
export type UserAccountFormInput = z.input<typeof userAccountFormSchema>
export type UserAccountForm = z.output<typeof userAccountFormSchema>

export const EMPTY_USER_ACCOUNT_FORM: UserAccountFormInput = {
  username: '',
  password: '',
  passwordConfirm: ''
}
