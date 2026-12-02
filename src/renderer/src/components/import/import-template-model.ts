import type { ImportTemplateKind } from '@shared/constants/import-templates'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export const IMPORT_TEMPLATE_ERROR = 'Şablon kaydedilemedi. Tekrar deneyin.'

export type ImportTemplateResult =
  { ok: true; notice: string | null } | { ok: false; message: string }

export async function saveImportTemplate(
  api: {
    save: (
      request: IpcRequest<'import-template:save'>
    ) => Promise<IpcResult<IpcResponse<'import-template:save'>>>
  },
  kind: ImportTemplateKind
): Promise<ImportTemplateResult> {
  try {
    const result = await api.save({ kind })
    if (!result.ok) return { ok: false, message: result.message }
    return {
      ok: true,
      notice: result.data.status === 'saved' ? `Şablon kaydedildi: ${result.data.fileName}` : null
    }
  } catch {
    return { ok: false, message: IMPORT_TEMPLATE_ERROR }
  }
}
