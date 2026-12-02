import { z } from 'zod'

/**
 * DEV: lisans denetimi kapalı (geliştirme/test); LICENSED: geçerli lisans var; TRIAL: 3 günlük deneme;
 * LOCKED: deneme bitti, lisans yok; DEMO: ayrı örnek veritabanı, gerçek veriye dokunmaz.
 */
export const LICENSE_STATES = ['DEV', 'LICENSED', 'TRIAL', 'LOCKED', 'DEMO'] as const
export type LicenseState = (typeof LICENSE_STATES)[number]

export const licenseStatusSchema = z.object({
  state: z.enum(LICENSE_STATES),
  /** Bu bilgisayarın kimliği (MHT-XXXXX-…); okunamadıysa null. */
  machineId: z.string().nullable(),
  /** Deneme bitiş anı (UTC ISO); yalnızca denemedeyken ve deneme bittiyse dolu. */
  trialEndsAt: z.string().nullable(),
  trialMsLeft: z.number().int().nullable(),
  customer: z.string().nullable(),
  licenseNo: z.string().nullable(),
  /** Kayıtlı lisans ya da kimlik okuma sorunu; ne yapılacağını söyleyen Türkçe metin. */
  problem: z.string().nullable(),
  /** Bu bilgisayarda kurulum yapılmış, yedeklenecek gerçek veri var mı. */
  hasData: z.boolean(),
  /** Kurulumda girilen firma unvanı (lisans isteğinde önerilir); yoksa null. */
  companyTitle: z.string().nullable()
})

export type LicenseStatus = z.infer<typeof licenseStatusSchema>

/** Yapıştırılan lisans metni ya da JSON dosya içeriği. */
export const licenseInstallTextRequestSchema = z.strictObject({
  text: z.string().trim().min(1, 'Lisans metnini yapıştırın').max(20_000, 'Lisans metni çok uzun')
})

export const licenseInstallResponseSchema = z.object({
  /** Dosya seçme penceresinden vazgeçildi. */
  cancelled: z.boolean(),
  status: licenseStatusSchema.nullable(),
  /** Uygulama yeniden başlıyor (kilitliyken etkinleştirildi). */
  restarting: z.boolean()
})

/** Lisans isteği e-posta taslağı: unvan kullanıcı tarafından düzenlenebilir, boş olabilir. */
export const licenseRequestSchema = z.strictObject({
  companyTitle: z.string().max(200, 'Unvan çok uzun')
})

export const licenseRequestResponseSchema = z.object({ opened: z.boolean() })

export const licenseRestartResponseSchema = z.object({ restarting: z.boolean() })

export const licenseSaveBackupResponseSchema = z.object({
  status: z.enum(['saved', 'cancelled']),
  fileName: z.string().nullable()
})
