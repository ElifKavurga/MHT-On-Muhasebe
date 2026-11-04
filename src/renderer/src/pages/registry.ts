import type { ComponentType } from 'react'
import type { NavKey } from '@renderer/components/layout/nav-items'
import { CashAccountsPage } from './CashAccountsPage'
import { ChequesPage } from './ChequesPage'
import { CustomersPage } from './CustomersPage'
import { DashboardPage } from './DashboardPage'
import { InvoicesPage } from './InvoicesPage'
import { ProductsPage } from './ProductsPage'
import { ReportsPage } from './ReportsPage'
import { SettingsPage } from './SettingsPage'

/** Menü anahtarı -> sayfa. Yeni menü öğesi eklenince burada karşılığı da tanımlanmalıdır. */
export const PAGES: Record<NavKey, ComponentType> = {
  ozet: DashboardPage,
  cariler: CustomersPage,
  faturalar: InvoicesPage,
  'urun-stok': ProductsPage,
  'kasa-banka': CashAccountsPage,
  'cek-senet': ChequesPage,
  raporlar: ReportsPage,
  ayarlar: SettingsPage
}
