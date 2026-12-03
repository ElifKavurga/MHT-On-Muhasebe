import type { ErrorReportContext } from '@shared/schemas/error-report'
import type { Api } from '@shared/types/api'

export type ErrorReportLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; context: ErrorReportContext }

/** Rapor içeriğini ana süreçten ister; hata her zaman gösterilebilir bir metne çevrilir. */
export async function loadErrorReport(api: Api['errorReport']): Promise<ErrorReportLoad> {
  try {
    const result = await api.getContext()
    return result.ok
      ? { status: 'ready', context: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: 'Uygulamayla iletişim kurulamadı.' }
  }
}
