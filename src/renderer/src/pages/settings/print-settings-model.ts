import type { IpcResponse } from '@shared/ipc/contract'
import type { PrintDocumentRequest } from '@shared/schemas/print'
import type { IpcResult } from '@shared/types/ipc'

export const TEST_PAGE_REQUEST: PrintDocumentRequest = { document: 'test-page' }

export const PRINT_HELP =
  'Deneme sayfası firma bilgilerinizle A4 olarak hazırlanır. Önizleme penceresinin Dosya menüsünden yazdırabilir (Ctrl+P) veya PDF olarak kaydedebilirsiniz (Ctrl+S).'

export const PREVIEW_FAILED_MESSAGE = 'Önizleme açılamadı. Tekrar deneyin.'
export const PDF_FAILED_MESSAGE = 'PDF kaydedilemedi. Tekrar deneyin.'

export type PrintActionResult = { ok: true; notice: string | null } | { ok: false; message: string }

interface PrintApi {
  preview: (request: PrintDocumentRequest) => Promise<IpcResult<IpcResponse<'print:preview'>>>
  savePdf: (request: PrintDocumentRequest) => Promise<IpcResult<IpcResponse<'print:save-pdf'>>>
}

/** Önizleme penceresini açar; başarıda bildirim yok (pencere kendisi görünür). */
export async function openPreview(
  api: PrintApi,
  request: PrintDocumentRequest
): Promise<PrintActionResult> {
  try {
    const result = await api.preview(request)
    return result.ok ? { ok: true, notice: null } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: PREVIEW_FAILED_MESSAGE }
  }
}

/** PDF'i kaydettirir; vazgeçilirse bildirim yok, kaydedilirse dosya adı gösterilir. */
export async function savePdf(
  api: PrintApi,
  request: PrintDocumentRequest
): Promise<PrintActionResult> {
  try {
    const result = await api.savePdf(request)
    if (!result.ok) return { ok: false, message: result.message }
    return {
      ok: true,
      notice: result.data.status === 'saved' ? `PDF kaydedildi: ${result.data.fileName}` : null
    }
  } catch {
    return { ok: false, message: PDF_FAILED_MESSAGE }
  }
}
