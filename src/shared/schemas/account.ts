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

/** Parola değiştirme isteği (sunucu): mevcut parola doğrulanır, yeni parola kuralları uygulanır. */
export const changePasswordRequestSchema = z.strictObject({
  currentPassword: z.string().min(1, 'Mevcut parolayı girin'),
  newPassword: passwordSchema
})

/** Form şeması: istek şemasına yeni parola tekrarı eklenir; tekrar sunucuya gönderilmez. */
export const changePasswordFormSchema = z
  .strictObject({
    currentPassword: z.string().min(1, 'Mevcut parolayı girin'),
    newPassword: passwordSchema,
    newPasswordConfirm: z.string()
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.newPasswordConfirm) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPasswordConfirm'],
        message: 'Parola tekrarı yeni parolayla aynı olmalı'
      })
    }
    if (value.newPassword !== '' && value.newPassword === value.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Yeni parola mevcut parolayla aynı olmamalı'
      })
    }
  })

const RECOVERY_CODE_CHARS = /^(MHT)?[23456789A-HJKMNP-Z]{12}$/

/** Kurtarma kodu biçimi: `MHT-XXXX-XXXX-XXXX`; büyük/küçük harf, tire ve boşluk fark etmez. */
export const recoveryCodeSchema = z
  .string()
  .min(1, 'Kurtarma kodunu girin')
  .refine(
    (value) => RECOVERY_CODE_CHARS.test(value.toUpperCase().replace(/[^A-Z0-9]/g, '')),
    'Kurtarma kodu MHT-XXXX-XXXX-XXXX biçiminde olmalı'
  )

/** Kurtarma koduyla parola sıfırlama isteği (oturumsuz). Tekrar alanı sunucuya gönderilmez. */
export const resetPasswordWithRecoveryCodeSchema = z.strictObject({
  recoveryCode: recoveryCodeSchema,
  newPassword: passwordSchema
})

export const resetPasswordFormSchema = z
  .strictObject({
    recoveryCode: recoveryCodeSchema,
    newPassword: passwordSchema,
    newPasswordConfirm: z.string()
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.newPasswordConfirm) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPasswordConfirm'],
        message: 'Parola tekrarı yeni parolayla aynı olmalı'
      })
    }
  })

export type ResetPasswordFormInput = z.input<typeof resetPasswordFormSchema>
export type ResetPasswordForm = z.output<typeof resetPasswordFormSchema>

export const EMPTY_RESET_PASSWORD_FORM: ResetPasswordFormInput = {
  recoveryCode: '',
  newPassword: '',
  newPasswordConfirm: ''
}

/** Yeni kurtarma kodu üretmek için mevcut parola istenir; eski kod geçersiz olur. */
export const regenerateRecoveryCodeRequestSchema = z.strictObject({
  currentPassword: z.string().min(1, 'Mevcut parolayı girin')
})

export const recoveryCodeResultSchema = z.object({ recoveryCode: z.string() })

export type ChangePasswordFormInput = z.input<typeof changePasswordFormSchema>
export type ChangePasswordForm = z.output<typeof changePasswordFormSchema>

export const EMPTY_CHANGE_PASSWORD_FORM: ChangePasswordFormInput = {
  currentPassword: '',
  newPassword: '',
  newPasswordConfirm: ''
}

export type InitialUserInput = z.input<typeof initialUserSchema>
export type UserAccountFormInput = z.input<typeof userAccountFormSchema>
export type UserAccountForm = z.output<typeof userAccountFormSchema>

export const EMPTY_USER_ACCOUNT_FORM: UserAccountFormInput = {
  username: '',
  password: '',
  passwordConfirm: ''
}
