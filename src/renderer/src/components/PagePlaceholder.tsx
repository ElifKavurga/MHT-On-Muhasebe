import { Space, Typography } from 'antd'
import { EmptyState } from './common/EmptyState'
import { AppPanelCard } from './AppPanelCard'
import { AppTableCard } from './AppTableCard'
import { PanelSurface } from './PanelSurface'
import { TableSurface } from './TableSurface'

interface PagePlaceholderProps {
  title: string
  /** `panel`: özet ekranları (bulanık zemin, yarı saydam kart); `table`: yoğun tablo ekranları. */
  variant: 'panel' | 'table'
}

/** Sayfa iskeleti: ilgili sprintte gerçek içerikle değiştirilir. */
export function PagePlaceholder({ title, variant }: PagePlaceholderProps): React.JSX.Element {
  const heading = (
    <Typography.Title level={4} style={{ margin: 0 }}>
      {title}
    </Typography.Title>
  )
  const body = <EmptyState title="Bu sayfa henüz hazır değil" />

  if (variant === 'panel') {
    return (
      <PanelSurface>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {heading}
          <AppPanelCard>{body}</AppPanelCard>
        </Space>
      </PanelSurface>
    )
  }
  return (
    <TableSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        {heading}
        <AppTableCard>
          <div style={{ padding: 12 }}>{body}</div>
        </AppTableCard>
      </Space>
    </TableSurface>
  )
}
