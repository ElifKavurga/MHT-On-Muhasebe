import { BankOutlined, FileTextOutlined, InboxOutlined, TeamOutlined } from '@ant-design/icons'
import { Alert, Button, Space, Typography, message } from 'antd'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { PanelSurface } from '@renderer/components/PanelSurface'
import type { PageProps } from './registry'
import { DashboardChartCards } from './dashboard/DashboardChartCards'
import {
  CriticalStockCard,
  RecentActivitiesCard,
  UpcomingDuesCard
} from './dashboard/DashboardLists'
import { DashboardQuickForms } from './dashboard/DashboardQuickForms'
import { DashboardRecordModals } from './dashboard/DashboardRecordModals'
import { KpiCards } from './dashboard/KpiCards'
import './dashboard/dashboard.css'
import {
  type LoadState,
  loadCharts,
  loadCriticalStock,
  loadRecentActivities,
  loadSummary,
  loadUpcomingDues
} from './dashboard/dashboard-model'
import { QUICK_ACTIONS, type QuickActionKey } from './dashboard/quick-actions'
import { type OpenedRecord, type RecordTarget, openRecord } from './dashboard/record-target'

const ACTION_ICONS: Record<QuickActionKey, ReactNode> = {
  'yeni-fatura': <FileTextOutlined />,
  'yeni-cari': <TeamOutlined />,
  'tahsilat-odeme': <BankOutlined />,
  'yeni-urun': <InboxOutlined />
}

const LOADING: { status: 'loading' } = { status: 'loading' }

/**
 * Yükleyiciyi `reloadKey` her değiştiğinde çalıştırır. Yükleniyor durumu türetilir: yanıtın anahtarı
 * güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
 */
function useKeyedLoad<T>(load: () => Promise<LoadState<T>>, reloadKey: number): LoadState<T> {
  const [loaded, setLoaded] = useState<{ key: number; state: LoadState<T> } | null>(null)
  useEffect(() => {
    let cancelled = false
    void load().then((state) => {
      if (!cancelled) setLoaded({ key: reloadKey, state })
    })
    return () => {
      cancelled = true
    }
  }, [load, reloadKey])
  return loaded?.key === reloadKey ? loaded.state : LOADING
}

const fetchSummary = (): ReturnType<typeof loadSummary> => loadSummary(window.api.dashboard)
const fetchCharts = (): ReturnType<typeof loadCharts> => loadCharts(window.api.dashboard)
const fetchActivities = (): ReturnType<typeof loadRecentActivities> =>
  loadRecentActivities(window.api.dashboard)
const fetchDues = (): ReturnType<typeof loadUpcomingDues> => loadUpcomingDues(window.api.dashboard)
const fetchStock = (): ReturnType<typeof loadCriticalStock> =>
  loadCriticalStock(window.api.dashboard)

/** Özet (ana sayfa): KPI kartları, grafikler, yaklaşan vadeler, kritik stok ve son işlemler. */
export function DashboardPage({ onNavigate }: PageProps): React.JSX.Element {
  const [reloadKey, setReloadKey] = useState(0)
  const summary = useKeyedLoad(fetchSummary, reloadKey)
  const charts = useKeyedLoad(fetchCharts, reloadKey)
  const activities = useKeyedLoad(fetchActivities, reloadKey)
  const dues = useKeyedLoad(fetchDues, reloadKey)
  const stock = useKeyedLoad(fetchStock, reloadKey)
  const [opened, setOpened] = useState<OpenedRecord | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const [quickAction, setQuickAction] = useState<QuickActionKey | null>(null)
  const [messageApi, messageHolder] = message.useMessage()

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  const open = useCallback((target: RecordTarget) => {
    setOpenError(null)
    void openRecord(window.api, target).then((outcome) => {
      if (outcome.ok) setOpened(outcome.opened)
      else setOpenError(outcome.message)
    })
  }, [])

  return (
    <PanelSurface>
      {messageHolder}
      <DashboardQuickForms
        action={quickAction}
        onClose={() => {
          setQuickAction(null)
        }}
        onSaved={(notice) => {
          setQuickAction(null)
          void messageApi.success(notice)
          reload()
        }}
      />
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
                setQuickAction(action.key)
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

        {openError ? (
          <Alert
            type="error"
            showIcon
            title={openError}
            closable={{
              onClose: () => {
                setOpenError(null)
              }
            }}
          />
        ) : null}

        <section aria-label="Yaklaşan vadeler ve kritik stok" className="mht-dash-row">
          <UpcomingDuesCard
            state={dues}
            onRetry={reload}
            onOpen={open}
            onShowAll={() => {
              onNavigate('faturalar')
            }}
          />
          <CriticalStockCard
            state={stock}
            onRetry={reload}
            onOpen={open}
            onShowAll={() => {
              onNavigate('urun-stok')
            }}
          />
        </section>

        <section aria-label="Son işlemler">
          <RecentActivitiesCard
            state={activities}
            onRetry={reload}
            onOpen={open}
            onShowAll={() => {
              onNavigate('faturalar')
            }}
          />
        </section>
      </Space>

      <DashboardRecordModals
        opened={opened}
        onClose={() => {
          setOpened(null)
        }}
        onChanged={reload}
      />
    </PanelSurface>
  )
}
