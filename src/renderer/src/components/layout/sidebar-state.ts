/** Yan menünün daraltılmış/açık durumu: yalnızca bu bilgisayardaki arayüz tercihi, veri değildir. */

export const SIDEBAR_COLLAPSED_KEY = 'mht.sidebar.collapsed'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/** Kayıtlı tercihi okur; kayıt yoksa ya da okunamazsa menü açık başlar. */
export function readSidebarCollapsed(storage: ReadableStorage | undefined): boolean {
  try {
    return storage?.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/** Tercihi kaydeder; depolama kullanılamıyorsa sessizce geçer (menü yine de çalışır). */
export function writeSidebarCollapsed(
  storage: WritableStorage | undefined,
  collapsed: boolean
): void {
  try {
    storage?.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    /* tercih kalıcı olmaz, uygulama etkilenmez */
  }
}
