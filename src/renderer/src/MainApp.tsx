import { useState } from 'react'
import { AppLayout } from '@renderer/components/layout/AppLayout'
import { DEFAULT_NAV_KEY, type NavKey } from '@renderer/components/layout/nav-items'
import { PAGES } from '@renderer/pages/registry'

interface MainAppProps {
  username: string
  onLogout: () => void
}

/** Oturum açıldıktan sonraki kabuk ve sayfalar; etkin menü anahtarı hangi sayfanın gösterileceğini belirler. */
export function MainApp({ username, onLogout }: MainAppProps): React.JSX.Element {
  const [activeKey, setActiveKey] = useState<NavKey>(DEFAULT_NAV_KEY)
  const Page = PAGES[activeKey]
  return (
    <AppLayout
      activeKey={activeKey}
      onNavigate={setActiveKey}
      onNewInvoice={() => {
        setActiveKey('faturalar')
      }}
      userName={username}
      onLogout={onLogout}
    >
      <Page onNavigate={setActiveKey} />
    </AppLayout>
  )
}
