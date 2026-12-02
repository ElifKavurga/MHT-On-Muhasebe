import type { PrintDocumentRequest } from '@shared/schemas/print'
import type { PrintShortcut } from '@renderer/shortcuts'

/**
 * Yazdırılabilir ekranların kaydı (S7-A1.4). Ekranda "Yazdır" düğmesi (`PrintButton`) göründüğü sürece
 * o ekranın belgesi buraya kayıtlıdır; Ctrl+P / Ctrl+Shift+P en üstteki (en son açılan) kaydı çalıştırır.
 * Böylece fatura ayrıntısı gibi bir pencere sayfanın üstünde açıkken kısayol o pencerenin belgesini basar.
 */
export interface PrintTarget {
  /** Basılacak belge ve ekrandaki süzgeci. */
  document: PrintDocumentRequest
  /** Veri henüz hazır değilse (yükleniyor, hata, boş) true; düğme de pasiftir. */
  disabled: boolean
  /** Seçimi çalıştırır (önizleme veya PDF); sonucu ve hatayı kendisi bildirir. */
  run: (choice: PrintShortcut) => void
}

export const NO_PRINT_TARGET_MESSAGE =
  'Bu ekran yazdırılamaz. Fatura, cari hareketleri veya rapor ekranında deneyin.'
export const PRINT_NOT_READY_MESSAGE =
  'Yazdırılacak veri henüz hazır değil. Rapor yüklenince tekrar deneyin.'

export type PrintTriggerOutcome = 'started' | 'none' | 'not-ready'

// Kayıtlar nesne olarak tutulur: ekran her çizimde `current`'i günceller, sıra bozulmaz.
const stack: { current: PrintTarget }[] = []

/** Ekranı kaydeder; dönen işlev kaydı kaldırır. Kayıt sırası üst üste açılma sırasıdır. */
export function registerPrintTarget(target: { current: PrintTarget }): () => void {
  stack.push(target)
  return () => {
    const index = stack.lastIndexOf(target)
    if (index !== -1) stack.splice(index, 1)
  }
}

/** Kısayolu en üstteki yazdırılabilir ekrana iletir. */
export function triggerPrint(choice: PrintShortcut): PrintTriggerOutcome {
  const top = stack[stack.length - 1]
  if (!top) return 'none'
  if (top.current.disabled) return 'not-ready'
  top.current.run(choice)
  return 'started'
}

/** Yalnızca testler için: kayıtlı ekran sayısı. */
export function printTargetCount(): number {
  return stack.length
}
