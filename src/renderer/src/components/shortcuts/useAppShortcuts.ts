import { message } from 'antd'
import { useEffect, useRef } from 'react'
import { NAV_ITEMS, type NavKey } from '@renderer/components/layout/nav-items'
import { appShortcut } from '@renderer/shortcuts'
import { NO_NEW_RECORD_MESSAGE, triggerNewRecord } from './new-record-target'

interface AppShortcutHandlers {
  onSearch: () => void
  onHelp: () => void
  onNavigate: (key: NavKey) => void
}

/** Ekranda açık bir pencere ya da çekmece var mı? (Kapalı antd pencereleri `display: none` kalır.) */
function isDialogOpen(): boolean {
  return Array.from(document.querySelectorAll('.ant-modal-wrap, .ant-drawer-open')).some(
    (el) => getComputedStyle(el).display !== 'none'
  )
}

/**
 * Ctrl+K, Ctrl+N, Ctrl+1..9 ve F1 dinleyicisi; ana kabukta bir kez kurulur. Bir pencere açıkken
 * yalnızca F1 çalışır: sayfa değiştirmek veya ikinci form açmak girilmiş veriyi kaybettirmesin.
 * Dönen öğe mesaj yuvasıdır.
 */
export function useAppShortcuts(handlers: AppShortcutHandlers): React.JSX.Element {
  const [messageApi, holder] = message.useMessage()
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const shortcut = appShortcut(e)
      if (shortcut === null) return
      e.preventDefault()
      if (e.repeat) return
      if (shortcut.kind === 'help') {
        latest.current.onHelp()
        return
      }
      if (isDialogOpen()) return
      if (shortcut.kind === 'search') latest.current.onSearch()
      else if (shortcut.kind === 'newRecord') {
        if (!triggerNewRecord()) void messageApi.info(NO_NEW_RECORD_MESSAGE)
      } else {
        const item = NAV_ITEMS[shortcut.index]
        if (item) latest.current.onNavigate(item.key)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [messageApi])

  return holder
}
