import type { IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'
import { relativeTime } from '@renderer/pages/backups/backups-list-model'

export type BackupIndicatorData = IpcResponse<'backup:get-indicator'>

/** ok: sorun yok; muted: bilgi (ör. Drive bağlı değil); warning/error: belirgin uyarı. */
export type IndicatorTone = 'ok' | 'muted' | 'warning' | 'error'

export interface IndicatorPart {
  /** Üst çubukta görünen kısa metin (ör. "Yerel 35 dk önce"). */
  label: string
  tone: IndicatorTone
  /** Uyarının gerekçesi (ipucunda ve uyarıda gösterilir); sorun yoksa null. */
  reason: string | null
}

export interface IndicatorView {
  tone: IndicatorTone
  local: IndicatorPart
  /** Google yapılandırılmamış veya bu bilgisayarda kullanılamıyorsa gösterilmez. */
  drive: IndicatorPart | null
}

const HOUR_MS = 60 * 60 * 1000
const SEVERITY: Record<IndicatorTone, number> = { ok: 0, muted: 0, warning: 1, error: 2 }

/** Gerekçede tam saat: "26 saat önce" (1 saatten azsa göreli metin). */
function hoursAgo(iso: string, now: Date): string {
  const hours = Math.floor((now.getTime() - new Date(iso).getTime()) / HOUR_MS)
  return hours >= 1 ? `${String(hours)} saat önce` : relativeTime(iso, now)
}

function olderThan(iso: string, hours: number, now: Date): boolean {
  return now.getTime() - new Date(iso).getTime() > hours * HOUR_MS
}

/**
 * Yerel yedek: zamanlayıcı çalışmıyorsa veya son deneme hatalıysa hata; son başarılı yedekten sonra
 * değişen veri eşikten (varsayılan 24 saat) uzun süredir yedeklenmediyse uyarı. Veri değişmediyse
 * eski yedek güncel sayılır (saatlik yedek değişiklik yoksa alınmaz).
 */
export function evaluateLocal(data: BackupIndicatorData, now: Date): IndicatorPart {
  const { local, thresholds } = data
  if (!local.available) {
    return {
      label: 'Otomatik yedek çalışmıyor',
      tone: 'error',
      reason: 'Yedek zamanlayıcısı başlatılamadı. Uygulamayı kapatıp yeniden açın.'
    }
  }
  const last = local.lastOkAt
  if (local.lastFailed) {
    return {
      label: 'Yerel yedek başarısız',
      tone: 'error',
      reason: last
        ? `Son yerel yedek denemesi başarısız; son başarılı yedek ${hoursAgo(last, now)}.`
        : 'Son yerel yedek denemesi başarısız; henüz başarılı yedek yok.'
    }
  }
  if (!last) {
    return local.unsavedChanges
      ? {
          label: 'Yerel yedek yok',
          tone: 'warning',
          reason:
            'Girilen veri henüz yedeklenmedi. İlk yedek bir saat içinde alınır; hemen almak için "Şimdi yedekle".'
        }
      : { label: 'Yerel yedek yok', tone: 'muted', reason: null }
  }
  const label = `Yerel ${relativeTime(last, now)}`
  if (local.unsavedChanges && olderThan(last, thresholds.localHours, now)) {
    return {
      label,
      tone: 'warning',
      reason: `Son yedek ${hoursAgo(last, now)}; sonra değişen veri yedeklenmedi.`
    }
  }
  return { label, tone: 'ok', reason: null }
}

/**
 * Drive: bağlı değilse uyarı yok ("bağlı değil"). Bağlantının yenilenmesi gerekiyorsa veya son
 * yükleme kalıcı hatayla bittiyse uyarı/hata; gönderilmeyi bekleyen yedek eşikten (varsayılan
 * 48 saat) uzun süredir bekliyorsa uyarı.
 */
export function evaluateDrive(data: BackupIndicatorData, now: Date): IndicatorPart | null {
  const { drive, thresholds } = data
  switch (drive.state) {
    case 'disabled':
    case 'unavailable':
      return null
    case 'disconnected':
      return { label: 'Drive bağlı değil', tone: 'muted', reason: null }
    case 'reconnect-required':
      return {
        label: 'Drive bağlantısı gerekiyor',
        tone: 'warning',
        reason:
          'Google bağlantısının süresi doldu veya izin geri alındı; yedekler Drive’a gönderilmiyor. Yedekleme sayfasından yeniden bağlanın.'
      }
    case 'connected':
      break
  }
  const last = drive.lastOkAt
  const lastText = last ? `Drive ${relativeTime(last, now)}` : 'Drive’da yedek yok'
  if (drive.lastFailed) {
    return {
      label: 'Drive yüklemesi başarısız',
      tone: 'error',
      reason: last
        ? `Son yedek Drive’a gönderilemedi; Drive’daki son yedek ${hoursAgo(last, now)}.`
        : 'Son yedek Drive’a gönderilemedi.'
    }
  }
  if (drive.pending > 0 && drive.oldestPendingAt) {
    if (olderThan(drive.oldestPendingAt, thresholds.driveHours, now)) {
      return {
        label: `Drive’a ${String(drive.pending)} yedek bekliyor`,
        tone: 'warning',
        reason: `Bekleyen en eski yedek ${hoursAgo(drive.oldestPendingAt, now)} alındı ve hâlâ Drive’a gönderilemedi. İnternet bağlantısını kontrol edin.`
      }
    }
    return { label: `${lastText} (${String(drive.pending)} bekliyor)`, tone: 'ok', reason: null }
  }
  return { label: lastText, tone: last ? 'ok' : 'muted', reason: null }
}

export function evaluateIndicator(data: BackupIndicatorData, now: Date): IndicatorView {
  const local = evaluateLocal(data, now)
  const drive = evaluateDrive(data, now)
  const parts = drive ? [local, drive] : [local]
  const worst = parts.reduce((a, b) => (SEVERITY[b.tone] > SEVERITY[a.tone] ? b : a))
  return { tone: SEVERITY[worst.tone] > 0 ? worst.tone : 'ok', local, drive }
}

/**
 * Üst çubukta yazılacak metin: uyarı varken yalnızca en ağır sorunlu kısım(lar), yoksa yerel ve
 * Drive birlikte ("Yerel 35 dk önce · Drive 2 sa önce").
 */
export function indicatorText(view: IndicatorView): string {
  const parts = view.drive ? [view.local, view.drive] : [view.local]
  const alerting = view.tone === 'warning' || view.tone === 'error'
  const shown = alerting ? parts.filter((p) => p.tone === view.tone) : parts
  return shown.map((p) => p.label).join(' · ')
}

/** Gösterge kendini bu aralıkla yeniler (göreli zaman metni de güncellenir). */
export const INDICATOR_REFRESH_MS = 60 * 1000

/** Yedek alındığında/geri yüklendiğinde sayfalar bu olayı yayar; gösterge hemen yenilenir. */
export const BACKUP_CHANGED_EVENT = 'mht:backup-changed'

export function notifyBackupChanged(): void {
  window.dispatchEvent(new Event(BACKUP_CHANGED_EVENT))
}

export type IndicatorState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: BackupIndicatorData }

export async function loadIndicator(api: {
  getIndicator: () => Promise<IpcResult<BackupIndicatorData>>
}): Promise<IndicatorState> {
  try {
    const result = await api.getIndicator()
    return result.ok ? { status: 'ready', data: result.data } : { status: 'error' }
  } catch {
    return { status: 'error' }
  }
}
