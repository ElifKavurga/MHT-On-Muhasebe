import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export type ExportRequest = IpcRequest<'export:list'>
export type ExportFormat = ExportRequest['format']

/** Hangi liste ve hangi süzgeç; biçim düğmeden seçilir. Birleşim üye üye korunur. */
export type ExportTarget = ExportRequest extends infer R
  ? R extends ExportRequest
    ? Omit<R, 'format'>
    : never
  : never

export const EXPORT_FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: 'Excel (.xlsx)',
  csv: 'CSV (.csv)'
}

export const EXPORT_ERROR = 'Liste dışa aktarılamadı. Tekrar deneyin.'

/**
 * Liste isteğinden sayfa alanlarını ayıklar: dışa aktarma ekrandaki süzgeçle tüm sayfaları kapsar.
 * Kullanım: `{ list: 'product', filters: withoutPaging(toListRequest(filters)) }`.
 */
export function withoutPaging<T extends { page?: number; pageSize?: number }>(
  request: T
): Omit<T, 'page' | 'pageSize'> {
  const filters: Partial<T> = { ...request }
  delete filters.page
  delete filters.pageSize
  return filters as Omit<T, 'page' | 'pageSize'>
}

export type ExportResult = { ok: true; notice: string | null } | { ok: false; message: string }

export function exportNotice(response: IpcResponse<'export:list'>): string | null {
  if (response.status === 'cancelled') return null
  return `${String(response.rowCount)} satır kaydedildi: ${response.fileName}`
}

export async function runExport(
  api: { list: (request: ExportRequest) => Promise<IpcResult<IpcResponse<'export:list'>>> },
  target: ExportTarget,
  format: ExportFormat
): Promise<ExportResult> {
  try {
    const result = await api.list({ ...target, format })
    if (!result.ok) return { ok: false, message: result.message }
    return { ok: true, notice: exportNotice(result.data) }
  } catch {
    return { ok: false, message: EXPORT_ERROR }
  }
}
