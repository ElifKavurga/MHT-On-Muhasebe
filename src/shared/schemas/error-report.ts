import { z } from 'zod'

/** Rapora eklenen en çok günlük satırı. */
export const ERROR_REPORT_LOG_LINES = 100
export const ERROR_REPORT_DESCRIPTION_MAX = 2000

/** Raporun uygulamanın eklediği kısmı (FR-67). Kişisel ve finansal veri içermez. */
export const errorReportContextSchema = z.object({
  /** UTC ISO. */
  createdAt: z.string(),
  appVersion: z.string(),
  os: z.string(),
  /** Bu bilgisayarın kurulum kimliği (MHT-XXXXX-…); okunamadıysa null. */
  installationId: z.string().nullable(),
  /** Eskiden yeniye son günlük satırları. */
  logLines: z.array(z.string()).max(ERROR_REPORT_LOG_LINES)
})

export type ErrorReportContext = z.infer<typeof errorReportContextSchema>

export const errorReportFormSchema = z.object({
  description: z
    .string()
    .trim()
    .min(10, 'Ne yaparken ne olduğunu en az 10 karakterle yazın')
    .max(ERROR_REPORT_DESCRIPTION_MAX, `En çok ${ERROR_REPORT_DESCRIPTION_MAX} karakter yazın`),
  consent: z
    .boolean()
    .refine((v) => v, 'Devam etmek için içeriği inceleyip onay kutusunu işaretleyin')
})

export type ErrorReportForm = z.infer<typeof errorReportFormSchema>

/**
 * Gönderim isteği. Rapor içeriği arayüzden alınmaz: ana süreç, önizlemede gösterdiği içeriği
 * `createdAt` ile bulur ve yalnızca açıklamayı ekler.
 */
export const errorReportSendRequestSchema = z.strictObject({
  ...errorReportFormSchema.shape,
  createdAt: z.string().max(40)
})

export const errorReportSendResponseSchema = z.object({ sent: z.literal(true) })

/** Dosyaya kaydetme: bilgisayardan bir şey çıkmadığı için onay istenmez; içerik yine ana süreçten gelir. */
export const errorReportSaveRequestSchema = z.strictObject({
  description: errorReportFormSchema.shape.description,
  createdAt: z.string().max(40)
})

export const errorReportSaveResponseSchema = z.object({
  status: z.enum(['saved', 'cancelled']),
  fileName: z.string().nullable()
})
