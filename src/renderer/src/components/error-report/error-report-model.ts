import { DEVELOPER_EMAIL } from '@shared/constants/app'
import type { ErrorReportContext } from '@shared/schemas/error-report'
import type { Api } from '@shared/types/api'

export type ErrorReportLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; context: ErrorReportContext }

/** Rapor içeriğini ana süreçten ister; hata her zaman gösterilebilir bir metne çevrilir. */
export async function loadErrorReport(
  api: Pick<Api['errorReport'], 'getContext'>
): Promise<ErrorReportLoad> {
  try {
    const result = await api.getContext()
    return result.ok
      ? { status: 'ready', context: result.data }
      : { status: 'error', message: result.message }
  } catch {
    return { status: 'error', message: 'Uygulamayla iletişim kurulamadı.' }
  }
}

export type ErrorReportSend = { ok: true } | { ok: false; message: string }

export async function sendErrorReport(
  api: Pick<Api['errorReport'], 'send'>,
  request: Parameters<Api['errorReport']['send']>[0]
): Promise<ErrorReportSend> {
  try {
    const result = await api.send(request)
    return result.ok ? { ok: true } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: 'Uygulamayla iletişim kurulamadı. Tekrar deneyin.' }
  }
}

export type ErrorReportSaved = { ok: true; notice: string | null } | { ok: false; message: string }

/** Dosyaya kaydeder; vazgeçilirse bildirim yoktur. */
export async function saveErrorReport(
  api: Pick<Api['errorReport'], 'save'>,
  request: Parameters<Api['errorReport']['save']>[0]
): Promise<ErrorReportSaved> {
  try {
    const result = await api.save(request)
    if (!result.ok) return { ok: false, message: result.message }
    return {
      ok: true,
      notice:
        result.data.status === 'saved'
          ? `${result.data.fileName ?? 'Rapor'} kaydedildi. Dosyayı ${DEVELOPER_EMAIL} adresine e-postayla gönderin.`
          : null
    }
  } catch {
    return { ok: false, message: 'Uygulamayla iletişim kurulamadı. Tekrar deneyin.' }
  }
}
