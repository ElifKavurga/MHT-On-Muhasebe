import type { IpcResponse } from '@shared/ipc/contract'
import type { Api } from '@shared/types/api'

export type MailPermissionView =
  | { kind: 'unavailable'; text: string }
  | { kind: 'needs-connection'; text: string }
  | { kind: 'can-ask'; text: string }
  | { kind: 'allowed'; text: string }

/** Google durumuna göre pencerede ne gösterileceği; her durumda ne yapılacağını söyler. */
export function mailPermissionView(status: IpcResponse<'google:get-status'>): MailPermissionView {
  if (status.state === 'disabled' || status.state === 'unavailable') {
    return { kind: 'unavailable', text: 'Bu kurulumda Gmail ile gönderme kullanılamıyor.' }
  }
  if (status.state !== 'connected') {
    return {
      kind: 'needs-connection',
      text: 'Gmail ile göndermek için önce Yedekleme sayfasından Google hesabını bağlayın.'
    }
  }
  if (status.mailAllowed) return { kind: 'allowed', text: 'Gmail ile gönderme izni verilmiş.' }
  return {
    kind: 'can-ask',
    text: 'Gmail ile göndermek için e-posta gönderme izni gerekir; uygulama postanızı okuyamaz. Yedeklemede kullandığınız hesabı seçin. Google “doğrulanmamış uygulama” uyarısı gösterebilir.'
  }
}

export type MailActionResult = { ok: true } | { ok: false; message: string }

export async function requestMailPermission(
  api: Pick<Api['google'], 'enableMail'>
): Promise<MailActionResult> {
  try {
    const result = await api.enableMail()
    return result.ok ? { ok: true } : { ok: false, message: result.message }
  } catch {
    return { ok: false, message: 'İzin alınamadı. Tekrar deneyin.' }
  }
}
