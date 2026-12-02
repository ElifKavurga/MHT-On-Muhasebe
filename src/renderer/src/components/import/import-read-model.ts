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

type ValidateApi = {
  validate: (
    request: IpcRequest<'import:validate'>
  ) => Promise<IpcResult<IpcResponse<'import:validate'>>>
  saveErrorReport: (
    request: IpcRequest<'import:error-report'>
  ) => Promise<IpcResult<IpcResponse<'import:error-report'>>>
}

export type ImportValidation = IpcResponse<'import:validate'>
export type ValidateResult = { ok: true; data: ImportValidation } | { ok: false; message: string }

export async function validateImport(
  api: ValidateApi,
  token: string,
  mapping: (number | null)[]
): Promise<ValidateResult> {
  try {
    const result = await api.validate({ token, mapping })
    return result.ok ? { ok: true, data: result.data } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: 'Dosya doğrulanamadı. Tekrar deneyin.' }
  }
}

export async function saveImportErrorReport(
  api: ValidateApi,
  token: string
): Promise<{ ok: true; notice: string | null } | { ok: false; message: string }> {
  try {
    const result = await api.saveErrorReport({ token })
    if (!result.ok) return { ok: false, message: result.message }
    return {
      ok: true,
      notice:
        result.data.status === 'saved' ? `Hata raporu kaydedildi: ${result.data.fileName}` : null
    }
  } catch {
    return { ok: false, message: 'Hata raporu kaydedilemedi. Tekrar deneyin.' }
  }
}

export async function commitImport(
  api: {
    commit: (
      request: IpcRequest<'import:commit'>
    ) => Promise<IpcResult<IpcResponse<'import:commit'>>>
  },
  token: string
): Promise<{ ok: true; imported: number } | { ok: false; message: string }> {
  try {
    const result = await api.commit({ token })
    return result.ok
      ? { ok: true, imported: result.data.imported }
      : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: 'Satırlar kaydedilemedi. Hiçbir kayıt eklenmedi; tekrar deneyin.' }
  }
}
