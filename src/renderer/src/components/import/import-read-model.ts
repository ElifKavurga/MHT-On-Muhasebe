import type { ImportTemplateKind } from '@shared/constants/import-templates'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export type ImportReadData = Extract<IpcResponse<'import:read'>, { status: 'read' }>

export const IMPORT_READ_ERROR = 'Dosya okunamadı. Tekrar deneyin.'

export type ImportReadResult =
  { ok: true; data: ImportReadData | null } | { ok: false; message: string }

/** Dosya seçtirip okur; vazgeçilirse data null. */
export async function readImportFile(
  api: {
    read: (request: IpcRequest<'import:read'>) => Promise<IpcResult<IpcResponse<'import:read'>>>
  },
  kind: ImportTemplateKind
): Promise<ImportReadResult> {
  try {
    const result = await api.read({ kind })
    if (!result.ok) return { ok: false, message: result.message }
    return { ok: true, data: result.data.status === 'read' ? result.data : null }
  } catch {
    return { ok: false, message: IMPORT_READ_ERROR }
  }
}

/** Eşleştirmeye göre önizleme satırları: şablon sütunu sırasında, eşlenmeyen sütun boş. */
export function mappedPreview(
  preview: readonly (readonly string[])[],
  mapping: readonly (number | null)[]
): string[][] {
  return preview.map((row) => mapping.map((i) => (i === null ? '' : (row[i] ?? ''))))
}
