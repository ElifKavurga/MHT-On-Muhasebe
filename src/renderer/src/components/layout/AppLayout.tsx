import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { isToggleMenuShortcut } from '@renderer/shortcuts'
import './layout.css'
import { Header } from './Header'
import type { NavKey } from './nav-items'
import { Sidebar } from './Sidebar'
import { readSidebarCollapsed, writeSidebarCollapsed } from './sidebar-state'

interface AppLayoutProps {
  activeKey: NavKey
  onNavigate: (key: NavKey) => void
  onNewInvoice: () => void
  onOpenSearch: () => void
  userName: string
  onLogout: () => void
  children: ReactNode
}

/** Uygulama kabuğu: bulanık zemin üstünde yarı saydam, daralabilen menü, üst çubuk ve sayfa içeriği. */
export function AppLayout({
  activeKey,
  onNavigate,
  onNewInvoice,
  onOpenSearch,
  userName,
  onLogout,
  children
}: AppLayoutProps): React.JSX.Element {
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed(window.localStorage))

  const toggleMenu = useCallback(() => {
    setCollapsed((prev) => {
      writeSidebarCollapsed(window.localStorage, !prev)
      return !prev
    })
  }, [])

  // Ctrl+B: menüyü daralt / aç (kısayol metni merkezi dosyada).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!isToggleMenuShortcut(e)) return
      e.preventDefault()
      toggleMenu()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [toggleMenu])

  return (
    <div className="mht-shell mht-backdrop">
      <Sidebar
        activeKey={activeKey}
        collapsed={collapsed}
        onNavigate={onNavigate}
        onNewInvoice={onNewInvoice}
      />
      <div className="mht-shell-main">
        <Header
          collapsed={collapsed}
          onToggleMenu={toggleMenu}
          onOpenSearch={onOpenSearch}
          userName={userName}
          onLogout={onLogout}
          onOpenBackups={() => {
            onNavigate('yedekleme')
          }}
        />
        <main className="mht-content">{children}</main>
      </div>
    </div>
  )
}
