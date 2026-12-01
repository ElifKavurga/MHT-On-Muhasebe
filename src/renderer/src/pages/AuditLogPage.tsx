import { Space, Typography } from 'antd'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { TableSurface } from '@renderer/components/TableSurface'
import { AuditLogList } from './audit/AuditLogList'

/** Denetim kaydı sayfası (tablo stili, S6-A6): kritik işlemler kim, ne zaman, neyi değiştirdi (NFR-05). */
export function AuditLogPage(): React.JSX.Element {
  return (
    <TableSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Denetim kaydı
        </Typography.Title>
        <AppTableCard>
          <AuditLogList />
        </AppTableCard>
      </Space>
    </TableSurface>
  )
}
