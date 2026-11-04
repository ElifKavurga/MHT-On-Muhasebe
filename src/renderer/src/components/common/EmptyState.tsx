import { Empty, Typography } from 'antd'
import type { ReactNode } from 'react'

interface EmptyStateProps {
  /** Alan seviyesinde, cümle düzeninde mesaj, örn. "Henüz cari kayıt bulunmuyor". */
  title: string
  /** Ne yapılabileceğini söyleyen kısa açıklama, örn. "Yeni cari ekleyerek başlayın". */
  description?: string
  /** Genellikle bir birincil işlem düğmesi. */
  action?: ReactNode
}

export function EmptyState({ title, description, action }: EmptyStateProps): React.JSX.Element {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      style={{ padding: 24, margin: 0 }}
      description={
        <>
          <Typography.Text strong>{title}</Typography.Text>
          {description ? (
            <>
              <br />
              <Typography.Text type="secondary">{description}</Typography.Text>
            </>
          ) : null}
        </>
      }
    >
      {action}
    </Empty>
  )
}
