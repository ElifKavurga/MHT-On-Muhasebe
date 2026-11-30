import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export const BACKUP_NOW_ERROR = 'Yedek alınamadı. Tekrar deneyin.'
export const BACKUP_NOW_HELP =
  'Uygulama açıkken veri değiştiyse her saat ve kapanırken otomatik yedek alınır. Elle alınan yedekler otomatik silinmez.'

/** Bayt sayısını okunur biçime çevirir (1024 tabanlı, Türkçe ondalık). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} ${units[unit]}`
}

interface BackupApi {
  createNow: () => Promise<IpcResult<IpcResponse<'backup:create-now'>>>
}

export const SAVE_TO_FOLDER_ERROR = 'Yedek klasöre kaydedilemedi. Tekrar deneyin.'
export const SAVE_TO_FOLDER_HELP =
  'Yeni bir yedek alınır ve seçtiğiniz klasöre veya USB belleğe kopyalanır; kopya sağlama toplamıyla doğrulanır.'

interface FolderBackupApi {
  saveToFolder: (
    request: IpcRequest<'backup:save-to-folder'>
  ) => Promise<IpcResult<IpcResponse<'backup:save-to-folder'>>>
}

export type SaveToFolderResult =
  { ok: true; notice: string } | { ok: true; notice: null } | { ok: false; message: string }

/** "Klasöre kaydet": vazgeçilirse bildirim yoktur (`notice: null`). */
export async function runSaveToFolder(
  api: FolderBackupApi,
  backupId?: number
): Promise<SaveToFolderResult> {
  try {
    const result = await api.saveToFolder(backupId === undefined ? {} : { backupId })
    if (!result.ok) return { ok: false, message: result.message }
    if (result.data.status === 'cancelled') return { ok: true, notice: null }
    const { folder, fileName, sizeBytes } = result.data
    return {
      ok: true,
      notice: `Yedek klasöre kaydedildi: ${folder} — ${fileName} (${formatBytes(sizeBytes)})`
    }
  } catch {
    return { ok: false, message: SAVE_TO_FOLDER_ERROR }
  }
}

export type BackupNowResult = { ok: true; notice: string } | { ok: false; message: string }

/** "Şimdi yedekle": sonucu kullanıcıya gösterilecek metne çevirir. */
export async function runBackupNow(api: BackupApi): Promise<BackupNowResult> {
  try {
    const result = await api.createNow()
    if (!result.ok) return { ok: false, message: result.message }
    const size = result.data.sizeBytes === null ? '' : ` (${formatBytes(result.data.sizeBytes)})`
    return { ok: true, notice: `Yedek alındı: ${result.data.fileName ?? ''}${size}` }
  } catch {
    return { ok: false, message: BACKUP_NOW_ERROR }
  }
}
