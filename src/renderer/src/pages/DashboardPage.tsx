import { BankOutlined, FileTextOutlined, InboxOutlined, TeamOutlined } from '@ant-design/icons'
import { Button, Space, Tag, Typography } from 'antd'
import type { ReactNode } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import type { PageProps } from './registry'
import { formatTL } from '@shared/utils/currency'
import { FlatBarChart } from './dashboard/FlatBarChart'
import './dashboard/dashboard.css'
import {
  SAMPLE_CASHFLOW_CHART,
  SAMPLE_KPIS,
  SAMPLE_RECENT_ACTIVITIES,
  SAMPLE_SALES_CHART,
  SAMPLE_UPCOMING_DUES,
  dueLabel,
  dueTone,
  kpiValueText
} from './dashboard/dashboard-model'
import { QUICK_ACTIONS, type QuickActionKey } from './dashboard/quick-actions'

const ACTION_ICONS: Record<QuickActionKey, ReactNode> = {
  'yeni-fatura': <FileTextOutlined />,
  'yeni-cari': <TeamOutlined />,
  'tahsilat-odeme': <BankOutlined />,
  'yeni-urun': <InboxOutlined />
}

const DUE_TAG_COLOR = { overdue: 'error', soon: 'warning', later: 'default' } as const

/** Özet (ana sayfa) iskeleti: KPI kartları, grafikler, listeler. Değerler örnektir; gerçek veri Sprint 6'da bağlanır. */
export function DashboardPage({ onNavigate }: PageProps): React.JSX.Element {
  return (
    <PanelSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <div className="mht-dash-heading">
          <Typography.Title level={4} style={{ margin: 0 }}>
            Özet
          </Typography.Title>
          <Tag>Örnek veri</Tag>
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
          {SAMPLE_KPIS.map((kpi) => (
            <AppPanelCard key={kpi.key} size="small">
              <Typography.Text type="secondary">{kpi.label}</Typography.Text>
              <div className="mht-kpi-value">{kpiValueText(kpi.cents)}</div>
              <Typography.Text type="secondary" className="mht-kpi-hint">
                {kpi.hint}
              </Typography.Text>
            </AppPanelCard>
          ))}
        </section>

        <section aria-label="Grafikler" className="mht-dash-row">
          <AppPanelCard title="Aylık satış">
            <FlatBarChart chart={SAMPLE_SALES_CHART} />
          </AppPanelCard>
          <AppPanelCard title="Nakit akışı">
            <FlatBarChart chart={SAMPLE_CASHFLOW_CHART} />
          </AppPanelCard>
        </section>

        <section aria-label="Listeler" className="mht-dash-row">
          <AppPanelCard title="Son işlemler">
            {SAMPLE_RECENT_ACTIVITIES.length === 0 ? (
              <EmptyState
                title="Henüz işlem bulunmuyor"
                description="Fatura veya tahsilat girildikçe burada listelenir"
              />
            ) : (
              <ul className="mht-dash-list">
                {SAMPLE_RECENT_ACTIVITIES.map((a) => (
                  <li key={a.id}>
                    <span>
                      {a.date} · {a.description}
                    </span>
                    <span className="mht-money">{formatTL(a.cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </AppPanelCard>
          <AppPanelCard title="Yaklaşan vadeler">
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
