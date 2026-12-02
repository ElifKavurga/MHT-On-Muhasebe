import type { ComponentType } from 'react'
import type { NavKey } from '@renderer/components/layout/nav-items'
import { AuditLogPage } from './AuditLogPage'
import { BackupsPage } from './BackupsPage'
import { CashAccountsPage } from './CashAccountsPage'
import { ChequesPage } from './ChequesPage'
import { CustomersPage } from './CustomersPage'
import { DashboardPage } from './DashboardPage'
import { InvoicesPage } from './InvoicesPage'
import { QuickSalePage } from './QuickSalePage'
import { ProductsPage } from './ProductsPage'
import { ReportsPage } from './ReportsPage'
import { SettingsPage } from './SettingsPage'

/** Menü anahtarı -> sayfa. Yeni menü öğesi eklenince burada karşılığı da tanımlanmalıdır. */
/** Sayfalara verilen ortak özellikler: başka bir sayfaya geçme. */
export interface PageProps {
  onNavigate: (key: NavKey) => void
}

export const PAGES: Record<NavKey, ComponentType<PageProps>> = {
  ozet: DashboardPage,
  cariler: CustomersPage,
  faturalar: InvoicesPage,
  'hizli-satis': QuickSalePage,
  'urun-stok': ProductsPage,
  'kasa-banka': CashAccountsPage,
  'cek-senet': ChequesPage,
  raporlar: ReportsPage,
  yedekleme: BackupsPage,
  denetim: AuditLogPage,
  ayarlar: SettingsPage
}
