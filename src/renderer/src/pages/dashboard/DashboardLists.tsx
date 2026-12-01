import { ExclamationCircleOutlined, WarningOutlined, ClockCircleOutlined } from '@ant-design/icons'
import { Button, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { ReactNode } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import type {
  CriticalStock,
  RecentActivity,
  UpcomingDue,
  UpcomingDues
} from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  ACTIVITY_LABELS,
  ACTIVITY_TAG_COLOR,
  DUE_KIND_LABELS,
  type LoadState,
  criticalStockText,
  dueLabel,
  dueTone,
  duesSummaryText
} from './dashboard-model'
import { type RecordTarget, activityTarget } from './record-target'

const DUE_TAG = {
  overdue: { color: 'error', icon: <ExclamationCircleOutlined /> },
  soon: { color: 'warning', icon: <ClockCircleOutlined /> }
} as const

/** Ortak yükleniyor/hata gövdesi; veri hazırsa `ready` çizilir. */
function body<T>(
  state: LoadState<T>,
  loadingMessage: string,
  onRetry: () => void,
  ready: (data: T) => ReactNode
): ReactNode {
  if (state.status === 'loading') return <LoadingState message={loadingMessage} />
  if (state.status === 'error')
    return <ErrorState message={state.message} hint="Tekrar deneyin" onRetry={onRetry} />
  return ready(state.data)
}

/** Satır düğmesi: tıklayınca veya Enter'la kaydı açar. */
function RowButton({
  onOpen,
  label,
  children
}: {
  onOpen: () => void
  label: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <button type="button" className="mht-dash-row-button" aria-label={label} onClick={onOpen}>
      {children}
    </button>
  )
}

interface ListProps<T> {
  state: LoadState<T>
  onRetry: () => void
  onOpen: (target: RecordTarget) => void
  onShowAll: () => void
}

const ACTIVITY_COLUMNS: ColumnsType<RecentActivity> = [
  {
    title: 'İşlem türü',
    dataIndex: 'kind',
    width: 140,
    render: (kind: RecentActivity['kind']) => (
      <Tag color={ACTIVITY_TAG_COLOR[kind]}>{ACTIVITY_LABELS[kind]}</Tag>
    )
  },
  { title: 'Tarih', dataIndex: 'date', width: 110, render: (v: string) => formatDate(v) },
  { title: 'Belge no', dataIndex: 'reference', width: 140, render: (v: string | null) => v ?? '' },
  { title: 'Cari / hesap', dataIndex: 'partyName', width: TEXT_COLUMN_WIDTH, ellipsis: true },
  { title: 'Tutar', dataIndex: 'amount', ...MONEY_COLUMN, render: (v: number) => formatTL(v) }
]

export function RecentActivitiesCard({
  state,
  onRetry,
  onOpen,
  onShowAll
}: ListProps<RecentActivity[]>): React.JSX.Element {
  return (
    <AppPanelCard
      title="Son işlemler"
      extra={
        <Button type="link" size="small" onClick={onShowAll}>
          Faturalara git
        </Button>
      }
    >
      {body(state, 'Son işlemler yükleniyor', onRetry, (items) =>
        items.length === 0 ? (
          <EmptyState
            title="Henüz işlem bulunmuyor"
            description="Fatura veya tahsilat girildikçe burada listelenir"
          />
        ) : (
          <Table<RecentActivity>
            size="small"
            rowKey="key"
            pagination={false}
            scroll={tableScroll(ACTIVITY_COLUMNS)}
            columns={ACTIVITY_COLUMNS}
            dataSource={items}
            rowClassName={() => 'mht-dash-clickable'}
            onRow={(record) => {
              const target = activityTarget(record)
              const open = (): void => {
                if (target) onOpen(target)
              }
              return {
                onClick: open,
                tabIndex: 0,
                onKeyDown: (e) => {
                  if (e.key === 'Enter') open()
                }
              }
            }}
          />
        )
      )}
    </AppPanelCard>
  )
}

function dueTitle(d: UpcomingDue): string {
  const number = d.invoiceNumber ?? 'Numarasız fatura'
  return `${number} · ${d.partyName}`
}

export function UpcomingDuesCard({
  state,
  onRetry,
  onOpen,
  onShowAll
}: ListProps<UpcomingDues>): React.JSX.Element {
  return (
    <AppPanelCard
      title="Yaklaşan vadeler"
      extra={
        <Button type="link" size="small" onClick={onShowAll}>
          Faturalara git
        </Button>
      }
    >
      {body(state, 'Yaklaşan vadeler yükleniyor', onRetry, (dues) =>
        dues.items.length === 0 ? (
          <EmptyState
            title="Geciken veya yaklaşan vade yok"
            description={`Vadesi geçmiş ya da ${dues.soonDays} gün içinde dolacak açık fatura burada görünür`}
          />
        ) : (
          <>
            <Typography.Text type="secondary" className="mht-kpi-hint">
              {duesSummaryText(dues)}
            </Typography.Text>
            <ul className="mht-dash-list">
              {dues.items.map((d) => {
                const tone = DUE_TAG[dueTone(d.daysLeft)]
                return (
                  <li key={d.invoiceId}>
                    <RowButton
                      label={`${dueTitle(d)} faturasını aç`}
                      onOpen={() => {
                        onOpen({ kind: 'invoice', id: d.invoiceId })
                      }}
                    >
                      <span className="mht-dash-list-main">
                        <span className="mht-dash-list-title">{dueTitle(d)}</span>
                        <Typography.Text type="secondary" className="mht-kpi-hint">
                          {DUE_KIND_LABELS[d.type]} · vade {formatDate(d.dueDate)}
                          {d.dueDateMissing ? ' (vade yazılmamış, peşin sayıldı)' : ''}
                        </Typography.Text>
                      </span>
                      <span className="mht-dash-list-side">
                        <Tag color={tone.color} icon={tone.icon}>
                          {dueLabel(d.daysLeft)}
                        </Tag>
                        <span className="mht-money">{formatTL(d.remaining)}</span>
                      </span>
                    </RowButton>
                  </li>
                )
              })}
            </ul>
          </>
        )
      )}
    </AppPanelCard>
  )
}

export function CriticalStockCard({
  state,
  onRetry,
  onOpen,
  onShowAll
}: ListProps<CriticalStock>): React.JSX.Element {
  return (
    <AppPanelCard
      title="Kritik stok"
      extra={
        <Button type="link" size="small" onClick={onShowAll}>
          Ürünlere git
        </Button>
      }
    >
      {body(state, 'Kritik stok yükleniyor', onRetry, (stock) =>
        stock.items.length === 0 ? (
          <EmptyState
            title="Kritik stokta ürün yok"
            description="Stoğu kritik seviyesine inen veya eksiye düşen ürünler burada görünür"
          />
        ) : (
          <>
            <Typography.Text type="secondary" className="mht-kpi-hint">
              {stock.total} ürün kritik seviyede
              {stock.total > stock.items.length ? `, ilk ${stock.items.length} gösteriliyor` : ''}
            </Typography.Text>
            <ul className="mht-dash-list">
              {stock.items.map((p) => (
                <li key={p.productId}>
                  <RowButton
                    label={`${p.name} stok hareketlerini aç`}
                    onOpen={() => {
                      onOpen({ kind: 'product', id: p.productId })
                    }}
                  >
                    <span className="mht-dash-list-main">
                      <span className="mht-dash-list-title">
                        {p.code ? `${p.code} · ` : ''}
                        {p.name}
                      </span>
                    </span>
                    <span className="mht-dash-list-side">
                      <Tag color={p.stock < 0 ? 'error' : 'warning'} icon={<WarningOutlined />}>
                        {p.stock < 0 ? 'Eksi stok' : 'Kritik'}
                      </Tag>
                      <span className="mht-kpi-hint">{criticalStockText(p)}</span>
                    </span>
                  </RowButton>
                </li>
              ))}
            </ul>
          </>
        )
      )}
    </AppPanelCard>
  )
}
