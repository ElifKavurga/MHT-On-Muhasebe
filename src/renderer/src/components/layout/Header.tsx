import { BellOutlined, LogoutOutlined, SearchOutlined, UserOutlined } from '@ant-design/icons'
import { Button, Tooltip, Typography } from 'antd'
import { SHORTCUTS } from '@renderer/shortcuts'
import { BackupIndicator } from './BackupIndicator'

interface HeaderProps {
  userName: string
  onLogout: () => void
  /** Yedek göstergesine tıklanınca Yedekleme sayfası açılır. */
  onOpenBackups: () => void
}

/** Üst çubuk: arama ve bildirimler ilgili sprintlerde işlev kazanır; yedek durumu S5-A6.2. */
export function Header({ userName, onLogout, onOpenBackups }: HeaderProps): React.JSX.Element {
  return (
    <header className="mht-header">
      <button type="button" className="mht-search" aria-label={`Ara (${SHORTCUTS.search})`}>
        <SearchOutlined />
        <span className="mht-search-label">Cari, fatura veya ürün ara</span>
        <kbd className="mht-kbd">{SHORTCUTS.search}</kbd>
      </button>
      <div className="mht-header-actions">
        <BackupIndicator onOpen={onOpenBackups} />
        <Tooltip title="Bildirim yok">
          <Button type="text" aria-label="Bildirimler" icon={<BellOutlined />} />
        </Tooltip>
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
