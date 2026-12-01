import { Typography } from 'antd'
import type { ReactNode } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import type { DashboardCharts } from '@shared/schemas/dashboard'
import { FlatBarChart } from './FlatBarChart'
import { InvoiceStatusChart } from './InvoiceStatusChart'
import { cashflowChart, isChartEmpty, monthFullLabel, salesChart } from './chart-model'
import type { LoadState } from './dashboard-model'

interface ChartCardProps {
  title: string
  state: LoadState<DashboardCharts>
  onRetry: () => void
  /** Veri hazırken gösterilecek içerik; null dönerse boş durum gösterilir. */
  render: (data: DashboardCharts) => ReactNode
  emptyTitle: string
  emptyDescription: string
}

function ChartCard({
  title,
  state,
  onRetry,
  render,
  emptyTitle,
  emptyDescription
}: ChartCardProps): React.JSX.Element {
  let body: ReactNode
  if (state.status === 'loading') body = <LoadingState message={`${title} yükleniyor`} />
  else if (state.status === 'error')
    body = <ErrorState message={state.message} hint="Tekrar deneyin" onRetry={onRetry} />
  else body = render(state.data) ?? <EmptyState title={emptyTitle} description={emptyDescription} />
  const range =
    state.status === 'ready' && state.data.months.length > 0
      ? `${monthFullLabel(state.data.months[0]?.month ?? '')} – ${monthFullLabel(
          state.data.months.at(-1)?.month ?? ''
        )}`
      : null
  return (
    <AppPanelCard
      title={title}
      extra={range ? <Typography.Text type="secondary">{range}</Typography.Text> : null}
    >
      {body}
    </AppPanelCard>
  )
}

/** Son 12 ayın aylık satış ve nakit akışı grafikleri ile satış faturası durum dağılımı. */
export function DashboardChartCards({
  charts,
  onRetry
}: {
  charts: LoadState<DashboardCharts>
  onRetry: () => void
}): React.JSX.Element {
  return (
    <>
      <ChartCard
        title="Aylık satış"
        state={charts}
        onRetry={onRetry}
        emptyTitle="Son 12 ayda satış yok"
        emptyDescription="Onaylı satış faturası girildikçe burada görünür"
        render={(data) => {
          const chart = salesChart(data.months)
          return isChartEmpty(chart) ? null : <FlatBarChart chart={chart} />
        }}
      />
      <ChartCard
        title="Nakit akışı"
        state={charts}
        onRetry={onRetry}
        emptyTitle="Son 12 ayda nakit hareketi yok"
        emptyDescription="Tahsilat ve ödemeler burada görünür; virmanlar sayılmaz"
        render={(data) => {
          const chart = cashflowChart(data.months)
          return isChartEmpty(chart) ? null : <FlatBarChart chart={chart} />
        }}
      />
      <ChartCard
        title="Satış faturası durumu"
        state={charts}
        onRetry={onRetry}
        emptyTitle="Son 12 ayda satış faturası yok"
        emptyDescription="Taslak, onaylı ve iptal edilen faturalar burada görünür"
        render={(data) =>
          data.invoiceStatus.some((s) => s.count > 0) ? (
            <InvoiceStatusChart counts={data.invoiceStatus} />
          ) : null
        }
      />
    </>
  )
}
