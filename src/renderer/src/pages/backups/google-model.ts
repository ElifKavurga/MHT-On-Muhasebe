import type { IpcResponse } from '@shared/ipc/contract'
import type { IpcResult } from '@shared/types/ipc'

export type GoogleStatus = IpcResponse<'google:get-status'>
export type GoogleState = GoogleStatus['state']

export type GoogleLoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: GoogleStatus }

export const GOOGLE_STATUS_ERROR = 'Google bağlantı durumu okunamadı'
export const CONNECT_ERROR = 'Google bağlantısı kurulamadı. Tekrar deneyin.'
export const DISCONNECT_ERROR = 'Google bağlantısı kesilemedi. Tekrar deneyin.'
export const WAITING_TEXT =
  'Tarayıcıda Google girişi bekleniyor. Hesabınızı seçip Drive iznini onaylayın; bitince bu sayfaya dönün.'
export const DISCONNECT_CONFIRM =
  'Bu bilgisayar Drive’a yedek yüklemeyi bırakır. Drive’daki yedekler silinmez; istediğiniz zaman yeniden bağlanabilirsiniz.'

export type GoogleAction = 'connect' | 'reconnect' | 'disconnect'

export interface GoogleSummary {
  /** Renk; her zaman metin ve ikonla birlikte gösterilir. */
  tone: 'success' | 'info' | 'warning' | 'error'
  title: string
  detail: string
  actions: readonly GoogleAction[]
}

/** Durumu ekranda gösterilecek metne ve düğmelere çevirir. */
export function describeGoogle(
  data: GoogleStatus,
  formatDateTime: (iso: string) => string
): GoogleSummary {
  switch (data.state) {
    case 'disabled':
      return {
        tone: 'info',
        title: 'Google bağlantısı bu kurulumda kapalı',
        detail: 'Uygulama Drive olmadan tam çalışır; yerel ve USB yedekleri kullanılır.',
        actions: []
      }
    case 'unavailable':
      return {
        tone: 'warning',
        title: 'Bu bilgisayarda güvenli saklama kullanılamıyor',
        detail:
          'Google bağlantısı şifreli saklanamadığı için kurulamaz. Yerel ve USB yedekleri çalışmaya devam eder.',
        actions: []
      }
    case 'disconnected':
      return {
        tone: 'info',
        title: 'Google Drive bağlı değil',
        detail:
          'Bağlanınca yedekler kendi Google Drive’ınızdaki uygulama klasörüne de yüklenir. Uygulama yalnızca kendi oluşturduğu dosyaları görür.',
        actions: ['connect']
      }
    case 'connected':
      return {
        tone: 'success',
        title: 'Google Drive bağlı',
        detail: data.connectedAt
          ? `Bağlantı tarihi: ${formatDateTime(data.connectedAt)}`
          : 'Bağlantı kayıtlı',
        actions: ['disconnect']
      }
    case 'reconnect-required':
      return {
        tone: 'error',
        title: 'Google bağlantısının yenilenmesi gerekiyor',
        detail:
          'İzin geri alınmış, süresi dolmuş veya kayıt bu bilgisayarda okunamadı. Yeniden bağlanın.',
        actions: ['reconnect']
      }
  }
}

interface GoogleApi {
  getStatus: () => Promise<IpcResult<IpcResponse<'google:get-status'>>>
  connect: () => Promise<IpcResult<IpcResponse<'google:connect'>>>
  cancelConnect: () => Promise<IpcResult<IpcResponse<'google:cancel-connect'>>>
  disconnect: () => Promise<IpcResult<IpcResponse<'google:disconnect'>>>
}

export async function loadGoogleStatus(
  api: Pick<GoogleApi, 'getStatus'>
): Promise<GoogleLoadState> {
  try {
    const result = await api.getStatus()
    if (!result.ok) return { status: 'error', message: result.message }
    return { status: 'ready', data: result.data }
  } catch {
    return { status: 'error', message: GOOGLE_STATUS_ERROR }
  }
}

export type ActionResult = { ok: true; notice: string | null } | { ok: false; message: string }

/** Bağlan: sonucu bekler (kullanıcı tarayıcıda onaylayana veya vazgeçene kadar). */
export async function runConnect(api: Pick<GoogleApi, 'connect'>): Promise<ActionResult> {
  try {
    const result = await api.connect()
    if (!result.ok) return { ok: false, message: result.message }
    return { ok: true, notice: 'Google Drive bağlandı' }
  } catch {
    return { ok: false, message: CONNECT_ERROR }
  }
}

export async function runCancelConnect(api: Pick<GoogleApi, 'cancelConnect'>): Promise<void> {
  try {
    await api.cancelConnect()
  } catch {
    // Vazgeçme başarısız olsa da giriş 5 dakikada kendiliğinden sona erer.
  }
}

export async function runDisconnect(api: Pick<GoogleApi, 'disconnect'>): Promise<ActionResult> {
  try {
    const result = await api.disconnect()
    if (!result.ok) return { ok: false, message: result.message }
    return {
      ok: true,
      notice: result.data.revokedAtGoogle
        ? 'Google bağlantısı kesildi'
        : 'Google bağlantısı bu bilgisayardan kaldırıldı. Google’a ulaşılamadığı için izin Google hesabınızda duruyor olabilir; Google hesabı ayarlarından kaldırabilirsiniz.'
    }
  } catch {
    return { ok: false, message: DISCONNECT_ERROR }
  }
}
