import type {
  BackupFailureReason,
  BackupKind,
  BackupListItem,
  BackupLogRecord,
  BackupTarget,
  DriveUploadStatus
} from '@shared/constants/backup'
import { PRE_UPDATE_BACKUP_LABEL } from '@shared/constants/backup'
import type { IpcRequest, IpcResponse } from '@shared/ipc/contract'
import { BACKUP_PAGE_SIZE_OPTIONS } from '@shared/schemas/backup'
import type { IpcResult } from '@shared/types/ipc'

export const PAGE_SIZE_OPTIONS = BACKUP_PAGE_SIZE_OPTIONS
export type BackupPageSize = (typeof BACKUP_PAGE_SIZE_OPTIONS)[number]

export type TargetFilter = BackupTarget | 'all'

export interface BackupListFilters {
  target: TargetFilter
  page: number
  pageSize: BackupPageSize
}

export const INITIAL_FILTERS: BackupListFilters = { target: 'all', page: 1, pageSize: 50 }

export const KIND_LABELS: Record<BackupKind, string> = {
  HOURLY: 'Saatlik',
  SHUTDOWN: 'Kapanış',
  MANUAL: 'Elle',
  PRE_RESTORE: 'Geri yükleme öncesi'
}

/** "Tür" sütunu; güncellemeden önce alınan yedek dosya adındaki etiketten tanınır. */
export function kindLabel(record: Pick<BackupLogRecord, 'kind' | 'fileName'>): string {
  return record.fileName?.includes(`-${PRE_UPDATE_BACKUP_LABEL}`)
    ? 'Güncelleme öncesi'
    : KIND_LABELS[record.kind]
}

export const TARGET_LABELS: Record<BackupTarget, string> = {
  LOCAL: 'Bu bilgisayar',
  FOLDER: 'Klasör/USB',
  DRIVE: 'Google Drive'
}

export const TARGET_FILTER_OPTIONS: readonly { value: TargetFilter; label: string }[] = [
  { value: 'all', label: 'Tüm hedefler' },
  { value: 'LOCAL', label: TARGET_LABELS.LOCAL },
  { value: 'FOLDER', label: TARGET_LABELS.FOLDER },
  { value: 'DRIVE', label: TARGET_LABELS.DRIVE }
]

export const FAILURE_LABELS: Record<BackupFailureReason, string> = {
  DISK_FULL: 'Diskte yer yok',
  NO_ACCESS: 'Klasöre yazılamıyor',
  TARGET_MISSING: 'Klasöre ulaşılamadı',
  CHECKSUM_MISMATCH: 'Sağlama toplamı tutmadı',
  SOURCE_MISSING: 'Yedek dosyası bulunamadı',
  UNKNOWN: 'Bilinmeyen hata'
}

/** Drive yüklemesinin hata nedenleri (BackupLog DRIVE/FAILED satırı). */
export const DRIVE_FAILURE_LABELS: Record<string, string> = {
  NETWORK: 'İnternet bağlantısı yok',
  AUTH: 'Google bağlantısı gerekiyor',
  RATE_LIMIT: 'Google istek sınırı',
  STORAGE_FULL: 'Drive’da yer yok',
  SERVER: 'Google hizmetinde sorun',
  OTHER: 'Drive yüklemesi reddedildi'
}

export function failureLabel(code: string | null): string {
  if (code === null) return FAILURE_LABELS.UNKNOWN
  return (
    (FAILURE_LABELS as Record<string, string>)[code] ??
    DRIVE_FAILURE_LABELS[code] ??
    FAILURE_LABELS.UNKNOWN
  )
}

export type DriveTone = 'success' | 'warning' | 'error' | 'default'

export interface DriveStatusView {
  text: string
  tone: DriveTone
  hint: string
}

const DRIVE_STATUS_VIEWS: Record<DriveUploadStatus, DriveStatusView> = {
  PENDING: {
    text: 'Bekliyor',
    tone: 'warning',
    hint: 'İnternet ve Google bağlantısı olunca kendiliğinden gönderilir.'
  },
  UPLOADED: {
    text: 'Gönderildi',
    tone: 'success',
    hint: 'Google Drive’daki "MHT Yedekleri" klasöründe.'
  },
  FAILED: {
    text: 'Gönderilemedi',
    tone: 'error',
    hint: 'Yeniden denemeyle düzelmedi; sonraki yedekler yine gönderilir. Günlük dosyasına bakın.'
  },
  DROPPED: {
    text: 'Gönderilmedi',
    tone: 'default',
    hint: 'Gönderilmeden önce yerel dosya saklama kuralıyla silindi.'
  }
}

/** Yerel yedek satırının Drive sütunu; Drive kuyruğuna girmemiş satırlarda null ("—"). */
export function driveStatusView(item: BackupListItem): DriveStatusView | null {
  if (item.target !== 'LOCAL' || item.driveStatus === null) return null
  return DRIVE_STATUS_VIEWS[item.driveStatus]
}

/** Listede Drive'a gönderilmeyi bekleyen yedek var mı (varsa sayfa kendini yeniler). */
export function hasPendingDrive(state: ListState): boolean {
  return state.status === 'ready' && state.items.some((i) => i.driveStatus === 'PENDING')
}

/** Bekleyen Drive yüklemesi varken listenin kendiliğinden yenilenme aralığı. */
export const PENDING_REFRESH_MS = 15 * 1000

export type RowStatus = 'ok' | 'failed' | 'pruned'

/** Tabloda gösterilen durum: başarılı, başarısız veya saklama kuralıyla silinmiş. */
export function rowStatus(record: BackupLogRecord): RowStatus {
  if (record.status === 'FAILED') return 'failed'
  return record.prunedAt === null ? 'ok' : 'pruned'
}

export const ROW_STATUS_TEXT: Record<RowStatus, string> = {
  ok: 'Başarılı',
  failed: 'Başarısız',
  pruned: 'Silindi'
}

/** Sağlama toplamının kısa gösterimi (ilk 12 karakter). */
export function shortSha(sha256: string | null): string {
  return sha256 ? sha256.slice(0, 12) : '—'
}

/** Yalnızca dosyası duran başarılı yerel yedekler klasöre kaydedilebilir. */
export function canSaveToFolder(record: BackupLogRecord): boolean {
  return record.target === 'LOCAL' && rowStatus(record) === 'ok'
}

/** "az önce", "35 dk önce", "3 sa önce", "2 gün önce". */
export function relativeTime(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'az önce'
  if (minutes < 60) return `${String(minutes)} dk önce`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${String(hours)} sa önce`
  return `${String(Math.floor(hours / 24))} gün önce`
}

export function toListRequest(filters: BackupListFilters): IpcRequest<'backup:list'> {
  return { target: filters.target, page: filters.page, pageSize: filters.pageSize }
}

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty'; hasFilters: boolean }
  | { status: 'ready'; items: BackupListItem[]; total: number }

export const LIST_LOAD_ERROR = 'Yedek listesi yüklenemedi'

interface BackupListApi {
  list: (request: IpcRequest<'backup:list'>) => Promise<IpcResult<IpcResponse<'backup:list'>>>
}

export async function loadBackups(
  api: BackupListApi,
  filters: BackupListFilters
): Promise<ListState> {
  try {
    const result = await api.list(toListRequest(filters))
    if (!result.ok) return { status: 'error', message: result.message }
    if (result.data.total === 0) return { status: 'empty', hasFilters: filters.target !== 'all' }
    return { status: 'ready', items: result.data.items, total: result.data.total }
  } catch {
    return { status: 'error', message: LIST_LOAD_ERROR }
  }
}

export type StatusState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: IpcResponse<'backup:get-status'> }

export const STATUS_LOAD_ERROR = 'Yedek durumu yüklenemedi'

interface BackupStatusApi {
  getStatus: () => Promise<IpcResult<IpcResponse<'backup:get-status'>>>
}

export async function loadBackupStatus(api: BackupStatusApi): Promise<StatusState> {
  try {
    const result = await api.getStatus()
    if (!result.ok) return { status: 'error', message: result.message }
    return { status: 'ready', data: result.data }
  } catch {
    return { status: 'error', message: STATUS_LOAD_ERROR }
  }
}

export type StatusTone = 'success' | 'warning' | 'error'

export interface StatusSummary {
  tone: StatusTone
  title: string
  detail: string | null
}

/**
 * Durum özeti metni: renk her zaman metinle birlikte verilir. Uyarı eşiği ve üst çubuk göstergesi
 * S5-A6.2'de gelecek; burada yalnızca son yedek ve son hata gösterilir.
 */
export function summarizeStatus(
  data: IpcResponse<'backup:get-status'>,
  now: Date,
  formatDateTime: (iso: string) => string
): StatusSummary {
  if (!data.available) {
    return {
      tone: 'error',
      title: 'Otomatik yedekleme çalışmıyor',
      detail: 'Uygulamayı kapatıp yeniden açın; sorun sürerse günlük dosyasına bakın.'
    }
  }
  const last = data.lastLocalOk
  const lastText = last
    ? `Son yerel yedek: ${formatDateTime(last.createdAt)} (${relativeTime(last.createdAt, now)})`
    : 'Henüz yerel yedek yok'
  if (data.lastLocalFailure) {
    return {
      tone: 'error',
      title: `Son yedek denemesi başarısız: ${failureLabel(data.lastLocalFailure.errorCode)}`,
      detail: `${lastText}. Sorunu giderip "Şimdi yedekle" ile tekrar deneyin.`
    }
  }
  if (!last) {
    return {
      tone: 'warning',
      title: 'Henüz yerel yedek yok',
      detail:
        'Veri değiştiğinde ilk yedek bir saat içinde alınır; hemen almak için "Şimdi yedekle".'
    }
  }
  return { tone: 'success', title: lastText, detail: null }
}
