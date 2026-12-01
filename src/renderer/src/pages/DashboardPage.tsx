import { BankOutlined, FileTextOutlined, InboxOutlined, TeamOutlined } from '@ant-design/icons'
import { Button, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import type { DashboardCharts, DashboardSummary, RecentActivity } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import type { PageProps } from './registry'
import { DashboardChartCards } from './dashboard/DashboardChartCards'
import { KpiCards } from './dashboard/KpiCards'
import './dashboard/dashboard.css'
import {
  ACTIVITY_LABELS,
  ACTIVITY_TAG_COLOR,
  type LoadState,
  SAMPLE_UPCOMING_DUES,
  dueLabel,
  dueTone,
  loadCharts,
  loadRecentActivities,
  loadSummary
} from './dashboard/dashboard-model'
import { QUICK_ACTIONS, type QuickActionKey } from './dashboard/quick-actions'

const ACTION_ICONS: Record<QuickActionKey, ReactNode> = {
  'yeni-fatura': <FileTextOutlined />,
  'yeni-cari': <TeamOutlined />,
  'tahsilat-odeme': <BankOutlined />,
  'yeni-urun': <InboxOutlined />
}

const DUE_TAG_COLOR = { overdue: 'error', soon: 'warning', later: 'default' } as const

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
  { title: 'Cari / hesap', dataIndex: 'partyName', width: TEXT_COLUMN_WIDTH, ellipsis: true },
  {
    title: 'Tutar',
    dataIndex: 'amount',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  }
]

const LOADING: { status: 'loading' } = { status: 'loading' }

/** Özet (ana sayfa): KPI kartları, grafikler ve son işlemler gerçek veridir; vadeler örnektir (S6-A1.4). */
export function DashboardPage({ onNavigate }: PageProps): React.JSX.Element {
  const [reloadKey, setReloadKey] = useState(0)
  const [summaryLoaded, setSummaryLoaded] = useState<{
    key: number
    state: LoadState<DashboardSummary>
  } | null>(null)
  const [chartsLoaded, setChartsLoaded] = useState<{
    key: number
    state: LoadState<DashboardCharts>
  } | null>(null)
  const [activitiesLoaded, setActivitiesLoaded] = useState<{
    key: number
    state: LoadState<RecentActivity[]>
  } | null>(null)

  // Yükleniyor durumu türetilir: yanıtın anahtarı güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
  const summary: LoadState<DashboardSummary> =
    summaryLoaded?.key === reloadKey ? summaryLoaded.state : LOADING
  const charts: LoadState<DashboardCharts> =
    chartsLoaded?.key === reloadKey ? chartsLoaded.state : LOADING
  const activities: LoadState<RecentActivity[]> =
    activitiesLoaded?.key === reloadKey ? activitiesLoaded.state : LOADING

  useEffect(() => {
    let cancelled = false
    void loadSummary(window.api.dashboard).then((state) => {
      if (!cancelled) setSummaryLoaded({ key: reloadKey, state })
    })
    void loadCharts(window.api.dashboard).then((state) => {
      if (!cancelled) setChartsLoaded({ key: reloadKey, state })
    })
    void loadRecentActivities(window.api.dashboard).then((state) => {
      if (!cancelled) setActivitiesLoaded({ key: reloadKey, state })
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  return (
    <PanelSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <div className="mht-dash-heading">
          <Typography.Title level={4} style={{ margin: 0 }}>
            Özet
          </Typography.Title>
        </div>

        <section aria-label="Hızlı işlemler" className="mht-dash-actions">
          {QUICK_ACTIONS.map((action) => (
            <Button
              key={action.key}
              type={action.primary ? 'primary' : 'default'}
              icon={ACTION_ICONS[action.key]}
              onClick={() => {
                onNavigate(action.target)
              }}
            >
              {action.label}
            </Button>
          ))}
        </section>

        <section aria-label="Özet göstergeler" className="mht-dash-kpis">
          <KpiCards summary={summary} onRetry={reload} />
        </section>

        <section aria-label="Grafikler" className="mht-dash-row">
          <DashboardChartCards charts={charts} onRetry={reload} />
        </section>

        <section aria-label="Listeler" className="mht-dash-row">
          <AppPanelCard title="Son işlemler">
            {activities.status === 'loading' ? (
              <LoadingState message="Son işlemler yükleniyor" />
            ) : activities.status === 'error' ? (
              <ErrorState message={activities.message} hint="Tekrar deneyin" onRetry={reload} />
            ) : activities.data.length === 0 ? (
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
                dataSource={activities.data}
              />
            )}
          </AppPanelCard>
          <AppPanelCard title="Yaklaşan vadeler" extra={<Tag>Örnek veri</Tag>}>
            {SAMPLE_UPCOMING_DUES.length === 0 ? (
              <EmptyState title="Yaklaşan vade bulunmuyor" />
            ) : (
              <ul className="mht-dash-list">
                {SAMPLE_UPCOMING_DUES.map((d) => (
                  <li key={d.id}>
                    <span>
                      {d.dueDate} · {d.party} ({d.kind})
                    </span>
                    <span>
                      <Tag color={DUE_TAG_COLOR[dueTone(d.daysLeft)]}>{dueLabel(d.daysLeft)}</Tag>
                      <span className="mht-money">{formatTL(d.cents)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </AppPanelCard>
        </section>
      </Space>
    </PanelSurface>
  )
}
