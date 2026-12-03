import { message } from 'antd'
import { useEffect, useState } from 'react'
import { InvoiceFormModal } from '@renderer/components/invoices/InvoiceFormModal'
import type { InvoiceFormTarget } from '@renderer/components/invoices/invoice-form-model'
import { AppLayout } from '@renderer/components/layout/AppLayout'
import { DEFAULT_NAV_KEY, type NavKey } from '@renderer/components/layout/nav-items'
import { NOTIFICATIONS_CHANGED_EVENT } from '@renderer/components/notifications/notification-model'
import { usePrintShortcuts } from '@renderer/components/print/usePrintShortcuts'
import { SearchPalette } from '@renderer/components/search/SearchPalette'
import type { SearchEntry } from '@renderer/components/search/search-model'
import { HelpModal } from '@renderer/components/shortcuts/HelpModal'
import { useAppShortcuts } from '@renderer/components/shortcuts/useAppShortcuts'
import { DashboardRecordModals } from '@renderer/pages/dashboard/DashboardRecordModals'
import { openRecord, type OpenedRecord } from '@renderer/pages/dashboard/record-target'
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
  const [searchOpen, setSearchOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [opened, setOpened] = useState<OpenedRecord | null>(null)
  // Aramadan açılan kayıtta ya da yan menüden kesilen faturada alttaki sayfa yeniden yüklensin.
  const [pageVersion, setPageVersion] = useState(0)
  const [messageApi, messageHolder] = message.useMessage()
  // Yan menüdeki "Yeni fatura": Faturalar sayfasına geçer ve formu hemen açar.
  const [invoiceForm, setInvoiceForm] = useState<InvoiceFormTarget | null>(null)
  const openSearch = (): void => {
    setSearchOpen(true)
  }
  // Ctrl+K arama, Ctrl+N yeni kayıt, Ctrl+1..9 sayfa, F1 yardım.
  const shortcutMessageHolder = useAppShortcuts({
    onSearch: openSearch,
    onHelp: () => {
      setHelpOpen(true)
    },
    onNavigate: setActiveKey
  })

  const select = (entry: SearchEntry): void => {
    setSearchOpen(false)
    if (entry.kind === 'page') setActiveKey(entry.page)
    else if (entry.kind === 'help') setHelpOpen(true)
    else {
      void openRecord(window.api, entry.target).then((outcome) => {
        if (outcome.ok) setOpened(outcome.opened)
        else void messageApi.error(outcome.message)
      })
    }
  }

  // Sayfa değişince bildirim sayısı yenilensin: fatura, tahsilat gibi işlemlerden sonra zil eski
  // sayıyı bir dakika boyunca göstermesin (kurallar her sorguda sunucuda yeniden değerlendirilir).
  useEffect(() => {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT))
  }, [activeKey])
  return (
    <>
      {printMessageHolder}
      {shortcutMessageHolder}
      {messageHolder}
      <AppLayout
        activeKey={activeKey}
        onNavigate={setActiveKey}
        onNewInvoice={() => {
          setActiveKey('faturalar')
          setInvoiceForm({ mode: 'create' })
        }}
        onOpenSearch={openSearch}
        userName={username}
        onLogout={onLogout}
      >
        <Page key={pageVersion} onNavigate={setActiveKey} />
      </AppLayout>
      <InvoiceFormModal
        target={invoiceForm}
        onClose={() => {
          setInvoiceForm(null)
        }}
        onSaved={(_invoice, notice) => {
          setInvoiceForm(null)
          void messageApi.success(notice)
          setPageVersion((n) => n + 1)
        }}
      />
      <SearchPalette
        open={searchOpen}
        onClose={() => {
          setSearchOpen(false)
        }}
        onSelect={select}
      />
      <HelpModal
        open={helpOpen}
        onClose={() => {
          setHelpOpen(false)
        }}
      />
      <DashboardRecordModals
        opened={opened}
        onClose={() => {
          setOpened(null)
        }}
        onChanged={() => {
          // Hızlı satışta sepet yalnızca ekranda tutulur; sayfa yeniden kurulmaz.
          if (activeKey !== 'hizli-satis') setPageVersion((n) => n + 1)
        }}
      />
    </>
  )
}
