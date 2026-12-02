import {
  AuditOutlined,
  BankOutlined,
  BarChartOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  FileTextOutlined,
  InboxOutlined,
  ShoppingCartOutlined,
  PlusOutlined,
  SettingOutlined,
  TeamOutlined,
  WalletOutlined
} from '@ant-design/icons'
import { Button, Menu } from 'antd'
import type { ReactNode } from 'react'
import { Logo } from './Logo'
import { NAV_ITEMS, type NavKey } from './nav-items'

const ICONS: Record<NavKey, ReactNode> = {
  ozet: <DashboardOutlined />,
  cariler: <TeamOutlined />,
  faturalar: <FileTextOutlined />,
  'hizli-satis': <ShoppingCartOutlined />,
  'urun-stok': <InboxOutlined />,
  'kasa-banka': <BankOutlined />,
  'cek-senet': <WalletOutlined />,
  raporlar: <BarChartOutlined />,
  yedekleme: <CloudUploadOutlined />,
  denetim: <AuditOutlined />,
  ayarlar: <SettingOutlined />
}

interface SidebarProps {
  activeKey: NavKey
  onNavigate: (key: NavKey) => void
  onNewInvoice: () => void
}

export function Sidebar({ activeKey, onNavigate, onNewInvoice }: SidebarProps): React.JSX.Element {
  return (
    <aside className="mht-sidebar">
      <Logo />
      <nav aria-label="Ana menü" className="mht-sidebar-nav">
        <Menu
          className="mht-nav"
          mode="inline"
          selectedKeys={[activeKey]}
          items={NAV_ITEMS.map((item) => ({
            key: item.key,
            label: item.label,
            icon: ICONS[item.key]
          }))}
          onClick={({ key }) => {
            onNavigate(key as NavKey)
          }}
        />
      </nav>
      <Button type="primary" icon={<PlusOutlined />} block onClick={onNewInvoice}>
        Yeni fatura
      </Button>
    </aside>
  )
}
