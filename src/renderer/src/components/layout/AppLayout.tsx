import type { ReactNode } from 'react'
import './layout.css'
import { Header } from './Header'
import type { NavKey } from './nav-items'
import { Sidebar } from './Sidebar'

interface AppLayoutProps {
  activeKey: NavKey
  onNavigate: (key: NavKey) => void
  onNewInvoice: () => void
  userName: string
  onLogout: () => void
  children: ReactNode
}

/** Uygulama kabuğu: solda logo ve hap menü, üstte arama/durum çubuğu, ortada sayfa içeriği. */
export function AppLayout({
  activeKey,
  onNavigate,
  onNewInvoice,
  userName,
  onLogout,
  children
}: AppLayoutProps): React.JSX.Element {
  return (
    <div className="mht-shell">
      <Sidebar activeKey={activeKey} onNavigate={onNavigate} onNewInvoice={onNewInvoice} />
      <div className="mht-shell-main">
        <Header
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
