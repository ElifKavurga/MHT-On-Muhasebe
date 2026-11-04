import {
  BellOutlined,
  CloudOutlined,
  LogoutOutlined,
  SearchOutlined,
  UserOutlined
} from '@ant-design/icons'
import { Button, Tooltip, Typography } from 'antd'
import { SHORTCUTS } from '@renderer/shortcuts'

interface HeaderProps {
  userName: string
  onLogout: () => void
}

/** Arama, yedek durumu ve bildirimler ilgili sprintlerde işlev kazanır; şimdilik yalnızca yerleşim. */
export function Header({ userName, onLogout }: HeaderProps): React.JSX.Element {
  return (
    <header className="mht-header">
      <button type="button" className="mht-search" aria-label={`Ara (${SHORTCUTS.search})`}>
        <SearchOutlined />
        <span className="mht-search-label">Cari, fatura veya ürün ara</span>
        <kbd className="mht-kbd">{SHORTCUTS.search}</kbd>
      </button>
      <div className="mht-header-actions">
        <Tooltip title="Yedek durumu henüz izlenmiyor">
          <Button type="text" aria-label="Yedek durumu" icon={<CloudOutlined />} />
        </Tooltip>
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
