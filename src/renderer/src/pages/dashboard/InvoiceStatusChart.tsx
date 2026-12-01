import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  EditOutlined,
  MinusCircleOutlined,
  StopOutlined
} from '@ant-design/icons'
import { Tag } from 'antd'
import type { ReactNode } from 'react'
import type { InvoiceChartStatus, InvoiceStatusCount } from '@shared/schemas/dashboard'
import { INVOICE_STATUS_TAG, invoiceStatusRows } from './chart-model'

const STATUS_ICON: Record<InvoiceChartStatus, ReactNode> = {
  PAID: <CheckCircleOutlined />,
  PARTIAL: <MinusCircleOutlined />,
  UNPAID: <ClockCircleOutlined />,
  DRAFT: <EditOutlined />,
  CANCELLED: <StopOutlined />
}

/** Satış faturalarının durum dağılımı: durum etiketi (renk + ikon + metin), adet payı çubuğu, tutar. */
export function InvoiceStatusChart({
  counts
}: {
  counts: readonly InvoiceStatusCount[]
}): React.JSX.Element {
  return (
    <ul className="mht-status-chart">
      {invoiceStatusRows(counts).map((row) => (
        <li key={row.status}>
          <Tag color={INVOICE_STATUS_TAG[row.status]} icon={STATUS_ICON[row.status]}>
            {row.label}
          </Tag>
          <div className="mht-kpi-bar" role="img" aria-label={`${row.label}: ${row.text}`}>
            <div className="mht-kpi-bar-fill" style={{ width: `${row.percent}%` }} />
          </div>
          <span className="mht-status-chart-text">{row.text}</span>
        </li>
      ))}
    </ul>
  )
}
