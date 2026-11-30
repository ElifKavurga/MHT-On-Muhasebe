import type { BackupLogRecord } from '@shared/constants/backup'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { formatBytes } from './backup-actions-model'
import { KIND_LABELS, shortSha } from './backups-list-model'

export const RESTORE_EXPLANATION =
  'Geri yüklemeden önce mevcut veri otomatik olarak yedeklenir. Seçilen yedek bütünlük kontrolünden geçerse mevcut verinin yerine konur ve uygulama yeniden başlar. Yedekten sonra girilen kayıtlar geri yüklenen veride olmaz.'

export const UNKNOWN_CHECKSUM_WARNING =
  'Bu dosyanın sağlama toplamı bu bilgisayarın yedek geçmişinde kayıtlı değil. Geri yüklemeden önce SQLite bütünlük kontrolü yapılır; yine de dosyanın güvendiğiniz bir MHT yedeği olduğundan emin olun.'

export const RESTART_NOTICE =
  'Yedek geri yüklendi; uygulama yeniden başlatılıyor. Ardından yeniden giriş yapın.'

export const PICK_FILE_ERROR = 'Dosya seçilemedi. Tekrar deneyin.'
export const RESTORE_ERROR = 'Geri yükleme başlatılamadı. Tekrar deneyin.'

/** Onay penceresinde gösterilecek geri yükleme adayı. */
export interface RestoreCandidate {
  request: IpcRequest<'backup:restore'>
  title: string
  rows: readonly (readonly [label: string, value: string])[]
  warning: string | null
}

/** Yalnızca dosyası duran başarılı yerel yedek listeden geri yüklenebilir. */
export function canRestore(record: BackupLogRecord): boolean {
  return (
    record.target === 'LOCAL' &&
    record.status === 'OK' &&
    record.prunedAt === null &&
    record.fileName !== null
  )
}

export function candidateFromRecord(
  record: BackupLogRecord,
  formatDateTime: (iso: string) => string
): RestoreCandidate {
  return {
    request: { source: 'backup', backupId: record.id },
    title: record.fileName ?? 'Yedek',
    rows: [
      ['Yedek tarihi', formatDateTime(record.createdAt)],
      ['Tür', KIND_LABELS[record.kind]],
      ['Boyut', record.sizeBytes === null ? '—' : formatBytes(record.sizeBytes)],
      ['Sağlama toplamı', shortSha(record.sha256)]
    ],
    warning: null
  }
}

type PickedFile = Extract<IpcResponse<'backup:pick-restore-file'>, { status: 'picked' }>

export function candidateFromPicked(
  picked: PickedFile,
  formatDateTime: (iso: string) => string
): RestoreCandidate {
  return {
    request: { source: 'file', token: picked.token },
    title: picked.fileName,
    rows: [
      ['Dosya', picked.fileName],
      ['Dosyanın değiştirilme tarihi', formatDateTime(picked.modifiedAt)],
      ['Boyut', formatBytes(picked.sizeBytes)],
      ['Sağlama toplamı', picked.checksumKnown ? 'Yedek geçmişinde kayıtlı' : 'Kayıtlı değil']
    ],
    warning: picked.checksumKnown ? null : UNKNOWN_CHECKSUM_WARNING
  }
}

interface RestoreApi {
  pickRestoreFile: () => Promise<IpcResult<IpcResponse<'backup:pick-restore-file'>>>
  restore: (
    request: IpcRequest<'backup:restore'>
  ) => Promise<IpcResult<IpcResponse<'backup:restore'>>>
}

export type PickResult =
  { ok: true; candidate: RestoreCandidate | null } | { ok: false; message: string }

/** "Dosyadan geri yükle": vazgeçilirse aday yoktur. */
export async function runPickRestoreFile(
  api: Pick<RestoreApi, 'pickRestoreFile'>,
  formatDateTime: (iso: string) => string
): Promise<PickResult> {
  try {
    const result = await api.pickRestoreFile()
    if (!result.ok) return { ok: false, message: result.message }
    if (result.data.status === 'cancelled') return { ok: true, candidate: null }
    return { ok: true, candidate: candidateFromPicked(result.data, formatDateTime) }
  } catch {
    return { ok: false, message: PICK_FILE_ERROR }
  }
}

export type RestoreResult = { ok: true } | { ok: false; message: string }

export async function runRestore(
  api: Pick<RestoreApi, 'restore'>,
  request: IpcRequest<'backup:restore'>
): Promise<RestoreResult> {
  try {
    const result = await api.restore(request)
    return result.ok ? { ok: true } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: RESTORE_ERROR }
  }
}
