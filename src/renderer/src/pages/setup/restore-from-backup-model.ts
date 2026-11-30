import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { formatBytes } from '../backups/backup-actions-model'
import { KIND_LABELS } from '../backups/backups-list-model'
import type { GoogleLoadState } from '../backups/google-model'
import {
  type PickResult,
  type RestoreCandidate,
  type RestoreResult,
  RESTORE_ERROR,
  candidateFromPicked
} from '../backups/restore-model'

export type DriveBackupItem = IpcResponse<'setup:list-drive-backups'>['items'][number]

export type DriveListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; folderFound: boolean }
  | { status: 'ready'; items: DriveBackupItem[] }

export const DRIVE_LIST_ERROR = 'Drive’daki yedekler listelenemedi. Tekrar deneyin.'
export const DOWNLOAD_ERROR = 'Yedek Drive’dan indirilemedi. Tekrar deneyin.'
export const SETUP_PICK_ERROR = 'Dosya seçilemedi. Tekrar deneyin.'

export const EMPTY_NO_FOLDER =
  'Bu Google hesabında "MHT Yedekleri" klasörü yok. Yedeklerin yüklendiği hesapla bağlandığınızdan emin olun ya da "Dosyadan geri dön"ü kullanın.'
export const EMPTY_FOLDER =
  '"MHT Yedekleri" klasöründe yedek yok. Yedeklerin yüklendiği hesapla bağlandığınızdan emin olun ya da "Dosyadan geri dön"ü kullanın.'

export const RESTORE_INTRO =
  'Daha önce bu uygulamayla aldığınız bir yedeği geri yükleyin. Geri yüklemeden sonra uygulama yeniden başlar ve yedekteki kullanıcı adı ve parolayla giriş yaparsınız.'

/** Kurulumda Google bölümü gösterilsin mi: yapılandırılmamış veya güvenli saklama yoksa yalnızca dosyadan. */
export function googleUsable(state: GoogleLoadState): boolean {
  return (
    state.status === 'ready' &&
    state.data.state !== 'disabled' &&
    state.data.state !== 'unavailable'
  )
}

interface SetupRestoreApi {
  googleStatus: () => Promise<IpcResult<IpcResponse<'setup:google-status'>>>
  listDriveBackups: () => Promise<IpcResult<IpcResponse<'setup:list-drive-backups'>>>
  downloadDriveBackup: (
    request: IpcRequest<'setup:download-drive-backup'>
  ) => Promise<IpcResult<IpcResponse<'setup:download-drive-backup'>>>
  pickRestoreFile: () => Promise<IpcResult<IpcResponse<'setup:pick-restore-file'>>>
  restore: (
    request: IpcRequest<'setup:restore'>
  ) => Promise<IpcResult<IpcResponse<'setup:restore'>>>
}

export async function loadDriveBackups(
  api: Pick<SetupRestoreApi, 'listDriveBackups'>
): Promise<DriveListState> {
  try {
    const result = await api.listDriveBackups()
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.items.length === 0) {
      return { status: 'empty', folderFound: result.data.folderFound }
    }
    return { status: 'ready', items: result.data.items }
  } catch {
    return { status: 'error', message: DRIVE_LIST_ERROR }
  }
}

type Picked = IpcResponse<'setup:download-drive-backup'>

/** Drive'dan indirilen yedeğin onay penceresi bilgisi. */
export function candidateFromDrive(
  picked: Picked,
  item: DriveBackupItem,
  formatDateTime: (iso: string) => string
): RestoreCandidate {
  return {
    request: { source: 'file', token: picked.token },
    title: picked.fileName,
    rows: [
      ['Yedek tarihi', formatDateTime(item.createdAt)],
      ['Tür', KIND_LABELS[item.kind]],
      ['Boyut', formatBytes(picked.sizeBytes)],
      ['Sağlama toplamı', 'Drive’daki değerle tutuyor']
    ],
    warning: null
  }
}

export type DownloadResult =
  { ok: true; candidate: RestoreCandidate } | { ok: false; message: string }

/** Seçilen yedeği indirir ve sağlama toplamını doğrular; geçerse onay penceresi açılır. */
export async function runDownload(
  api: Pick<SetupRestoreApi, 'downloadDriveBackup'>,
  item: DriveBackupItem,
  formatDateTime: (iso: string) => string
): Promise<DownloadResult> {
  try {
    const result = await api.downloadDriveBackup({ fileId: item.fileId })
    if (!result.ok) return { ok: false, message: result.message }
    return { ok: true, candidate: candidateFromDrive(result.data, item, formatDateTime) }
  } catch {
    return { ok: false, message: DOWNLOAD_ERROR }
  }
}

/** "Dosyadan geri dön" (USB/klasör): vazgeçilirse aday yoktur. */
export async function runSetupPick(
  api: Pick<SetupRestoreApi, 'pickRestoreFile'>,
  formatDateTime: (iso: string) => string
): Promise<PickResult> {
  try {
    const result = await api.pickRestoreFile()
    if (!result.ok) return { ok: false, message: result.message }
    if (result.data.status === 'cancelled') return { ok: true, candidate: null }
    return { ok: true, candidate: candidateFromPicked(result.data, formatDateTime) }
  } catch {
    return { ok: false, message: SETUP_PICK_ERROR }
  }
}

/** Kurulumdaki aday her zaman seçilmiş/indirilmiş dosyadır (token). */
export async function runSetupRestore(
  api: Pick<SetupRestoreApi, 'restore'>,
  candidate: RestoreCandidate
): Promise<RestoreResult> {
  if (candidate.request.source !== 'file') return { ok: false, message: RESTORE_ERROR }
  try {
    const result = await api.restore({ token: candidate.request.token })
    return result.ok ? { ok: true } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: RESTORE_ERROR }
  }
}
