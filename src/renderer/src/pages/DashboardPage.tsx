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
import type { DashboardSummary, RecentActivity } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import type { PageProps } from './registry'
import { FlatBarChart } from './dashboard/FlatBarChart'
import './dashboard/dashboard.css'
import {
  ACTIVITY_LABELS,
  ACTIVITY_TAG_COLOR,
  type LoadState,
  SAMPLE_CASHFLOW_CHART,
  SAMPLE_SALES_CHART,
  SAMPLE_UPCOMING_DUES,
  dueLabel,
  dueTone,
  kpiValueText,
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

interface KpiLine {
  /** Tutarın önündeki kısa etiket (ör. "Alacak"); dar kartta tutarın üstüne geçer. */
  prefix?: string
  value: string
}

interface KpiCardProps {
  label: string
  hint: string
  lines: readonly KpiLine[]
}

function KpiCard({ label, hint, lines }: KpiCardProps): React.JSX.Element {
  return (
    <AppPanelCard size="small">
      <Typography.Text type="secondary">{label}</Typography.Text>
      {lines.map((line) => (
        <div key={`${line.prefix ?? ''}${line.value}`} className="mht-kpi-value">
          {line.prefix ? <span>{line.prefix}</span> : null}
          {/* Kart çok daralırsa tutar kısalır; tam değer üzerine gelince görünür. */}
          <span className="mht-kpi-amount" title={line.value}>
            {line.value}
          </span>
        </div>
      ))}
      <Typography.Text type="secondary" className="mht-kpi-hint">
        {hint}
      </Typography.Text>
    </AppPanelCard>
  )
}

/** Özet (ana sayfa): KPI kartları ve son işlemler gerçek veridir; grafikler ve vadeler örnektir (Sprint 6). */
export function DashboardPage({ onNavigate }: PageProps): React.JSX.Element {
  const [reloadKey, setReloadKey] = useState(0)
  const [summaryLoaded, setSummaryLoaded] = useState<{
    key: number
    state: LoadState<DashboardSummary>
  } | null>(null)
  const [activitiesLoaded, setActivitiesLoaded] = useState<{
    key: number
    state: LoadState<RecentActivity[]>
  } | null>(null)

  // Yükleniyor durumu türetilir: yanıtın anahtarı güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
  const summary: LoadState<DashboardSummary> =
    summaryLoaded?.key === reloadKey ? summaryLoaded.state : LOADING
  const activities: LoadState<RecentActivity[]> =
    activitiesLoaded?.key === reloadKey ? activitiesLoaded.state : LOADING

  useEffect(() => {
    let cancelled = false
    void loadSummary(window.api.dashboard).then((state) => {
      if (!cancelled) setSummaryLoaded({ key: reloadKey, state })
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
          {summary.status === 'loading' ? (
            <LoadingState message="Özet göstergeler yükleniyor" />
          ) : summary.status === 'error' ? (
            <ErrorState message={summary.message} hint="Tekrar deneyin" onRetry={reload} />
          ) : (
            <>
              <KpiCard
                label="Toplam satış"
                hint="Onaylı satış faturaları"
                lines={[{ value: kpiValueText(summary.data.totalSales) }]}
              />
              <KpiCard
                label="Toplam alış"
                hint="Onaylı alış faturaları"
                lines={[{ value: kpiValueText(summary.data.totalPurchases) }]}
              />
              <KpiCard
                label="Kasa/banka varlıkları"
                hint="Tüm hesapların toplamı"
                lines={[{ value: kpiValueText(summary.data.cashAssets) }]}
              />
              <KpiCard
                label="Alacak / borç durumu"
                hint="Carilerin net bakiyeleri"
                lines={[
                  { prefix: 'Alacak', value: kpiValueText(summary.data.totalReceivable) },
                  { prefix: 'Borç', value: kpiValueText(summary.data.totalPayable) }
                ]}
              />
            </>
          )}
        </section>

        <section aria-label="Grafikler" className="mht-dash-row">
          <AppPanelCard title="Aylık satış" extra={<Tag>Örnek veri</Tag>}>
            <FlatBarChart chart={SAMPLE_SALES_CHART} />
          </AppPanelCard>
          <AppPanelCard title="Nakit akışı" extra={<Tag>Örnek veri</Tag>}>
            <FlatBarChart chart={SAMPLE_CASHFLOW_CHART} />
          </AppPanelCard>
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
