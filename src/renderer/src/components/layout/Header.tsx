import {
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SearchOutlined,
  UserOutlined
} from '@ant-design/icons'
import { Button, Tooltip, Typography } from 'antd'
import { ErrorReportButton } from '@renderer/components/error-report/ErrorReportButton'
import { NotificationCenter } from '@renderer/components/notifications/NotificationCenter'
import { SHORTCUTS } from '@renderer/shortcuts'
import { BackupIndicator } from './BackupIndicator'
import { LicenseIndicator } from './LicenseIndicator'

interface HeaderProps {
  userName: string
  onLogout: () => void
  /** Yedek göstergesine tıklanınca Yedekleme sayfası açılır. */
  onOpenBackups: () => void
  collapsed: boolean
  onToggleMenu: () => void
  onOpenSearch: () => void
}

/** Üst çubuk: menü düğmesi, arama, yedek durumu (S5-A6.2), bildirim merkezi (S6-A4.4) ve kullanıcı. */
export function Header({
  userName,
  onLogout,
  onOpenBackups,
  collapsed,
  onToggleMenu,
  onOpenSearch
}: HeaderProps): React.JSX.Element {
  const toggleLabel = collapsed ? 'Menüyü aç' : 'Menüyü daralt'
  return (
    <header className="mht-header">
      <div className="mht-header-start">
        <Tooltip title={`${toggleLabel} (${SHORTCUTS.toggleMenu})`}>
          <Button
            type="text"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            onClick={onToggleMenu}
          />
        </Tooltip>
        <button
          type="button"
          className="mht-search"
          aria-label={`Ara (${SHORTCUTS.search})`}
          onClick={onOpenSearch}
        >
          <SearchOutlined />
          <span className="mht-search-label">Cari, fatura veya ürün ara</span>
          <kbd className="mht-kbd">{SHORTCUTS.search}</kbd>
        </button>
      </div>
      <div className="mht-header-actions">
        <LicenseIndicator />
        <BackupIndicator onOpen={onOpenBackups} />
        <NotificationCenter />
        <ErrorReportButton />
        <div className="mht-user">
          <UserOutlined />
          <Typography.Text>{userName}</Typography.Text>
          <Button type="text" icon={<LogoutOutlined />} onClick={onLogout}>
            Çıkış yap
          </Button>
        </div>
      </div>
    </header>
  )
}
