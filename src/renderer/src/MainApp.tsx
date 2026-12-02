import { useEffect, useState } from 'react'
import { AppLayout } from '@renderer/components/layout/AppLayout'
import { DEFAULT_NAV_KEY, type NavKey } from '@renderer/components/layout/nav-items'
import { NOTIFICATIONS_CHANGED_EVENT } from '@renderer/components/notifications/notification-model'
import { usePrintShortcuts } from '@renderer/components/print/usePrintShortcuts'
import { PAGES } from '@renderer/pages/registry'

interface MainAppProps {
  username: string
  onLogout: () => void
}

/** Oturum açıldıktan sonraki kabuk ve sayfalar; etkin menü anahtarı hangi sayfanın gösterileceğini belirler. */
export function MainApp({ username, onLogout }: MainAppProps): React.JSX.Element {
  const [activeKey, setActiveKey] = useState<NavKey>(DEFAULT_NAV_KEY)
  const Page = PAGES[activeKey]
  // Ctrl+P / Ctrl+Shift+P: yazdırılabilir ekranda önizleme / PDF (S7-A1.4).
  const printMessageHolder = usePrintShortcuts()

  // Sayfa değişince bildirim sayısı yenilensin: fatura, tahsilat gibi işlemlerden sonra zil eski
  // sayıyı bir dakika boyunca göstermesin (kurallar her sorguda sunucuda yeniden değerlendirilir).
  useEffect(() => {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT))
  }, [activeKey])
  return (
    <>
      {printMessageHolder}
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
    </>
  )
}
