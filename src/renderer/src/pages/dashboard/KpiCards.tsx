import { ArrowDownOutlined, ArrowUpOutlined, MinusOutlined } from '@ant-design/icons'
import { Skeleton, Typography } from 'antd'
import type { ReactNode } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { ErrorState } from '@renderer/components/common/ErrorState'
import type { DashboardSummary } from '@shared/schemas/dashboard'
import { formatTL } from '@shared/utils/currency'
import type { LoadState } from './dashboard-model'
import {
  type CashKey,
  type KpiCardModel,
  type TrendDirection,
  cashSegments,
  kpiCards,
  openShareText,
  salesTrend,
  sharePercent
} from './kpi-model'

const KPI_KEYS: KpiCardModel['key'][] = ['sales', 'cash', 'receivable', 'payable']

const TREND_ICON: Record<TrendDirection, ReactNode> = {
  up: <ArrowUpOutlined aria-hidden />,
  down: <ArrowDownOutlined aria-hidden />,
  same: <MinusOutlined aria-hidden />,
  none: null
}

const SEGMENT_CLASS: Record<CashKey, string> = {
  cash: 'mht-kpi-seg-cash',
  bank: 'mht-kpi-seg-bank',
  pos: 'mht-kpi-seg-pos'
}

/** Düz ilerleme çubuğu; anlamı `label` ile ekran okuyucuya da söylenir. */
function Bar({ percent, label }: { percent: number; label: string }): React.JSX.Element {
  return (
    <div className="mht-kpi-bar" role="img" aria-label={label}>
      <div className="mht-kpi-bar-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}

function SalesFooter({ s }: { s: DashboardSummary }): React.JSX.Element {
  const trend = salesTrend(s.period, s.previousPeriod)
  return (
    <>
      <Bar percent={trend.percent} label={trend.text} />
      <Typography.Text type="secondary" className="mht-kpi-hint">
        {TREND_ICON[trend.direction]} {trend.text}
      </Typography.Text>
    </>
  )
}

function CashFooter({ s }: { s: DashboardSummary }): React.JSX.Element | null {
  const segments = cashSegments(s.cashByType)
  if (segments.length === 0) return null
  const text = segments.map((seg) => `${seg.label} ${formatTL(seg.cents)}`).join(' · ')
  return (
    <>
      <div className="mht-kpi-bar mht-kpi-bar-stacked" role="img" aria-label={text}>
        {segments.map((seg) =>
          seg.percent > 0 ? (
            <div
              key={seg.key}
              className={SEGMENT_CLASS[seg.key]}
              style={{ width: `${seg.percent}%` }}
            />
          ) : null
        )}
      </div>
      <div className="mht-kpi-legend">
        {segments.map((seg) => (
          <span key={seg.key}>
            <span className={`mht-kpi-swatch ${SEGMENT_CLASS[seg.key]}`} aria-hidden />
            {seg.label} {formatTL(seg.cents)}
          </span>
        ))}
      </div>
    </>
  )
}

function ShareFooter({ part, other }: { part: number; other: number }): React.JSX.Element | null {
  if (part + other === 0) return null
  const percent = sharePercent(part, other)
  const text = openShareText(percent)
  return (
    <>
      <Bar percent={percent} label={text} />
      <Typography.Text type="secondary" className="mht-kpi-hint">
        {text}
      </Typography.Text>
    </>
  )
}

function footer(key: KpiCardModel['key'], s: DashboardSummary): ReactNode {
  switch (key) {
    case 'sales':
      return <SalesFooter s={s} />
    case 'cash':
      return <CashFooter s={s} />
    case 'receivable':
      return <ShareFooter part={s.totalReceivable} other={s.totalPayable} />
    case 'payable':
      return <ShareFooter part={s.totalPayable} other={s.totalReceivable} />
  }
}

interface KpiCardsProps {
  summary: LoadState<DashboardSummary>
  onRetry: () => void
}

/** FR-42 göstergeleri: dönem cirosu, kasa/banka mevcudu, toplam alacak, toplam borç. */
export function KpiCards({ summary, onRetry }: KpiCardsProps): React.JSX.Element {
  if (summary.status === 'error') {
    return (
      <div className="mht-kpi-error">
        <ErrorState message={summary.message} hint="Tekrar deneyin" onRetry={onRetry} />
      </div>
    )
  }
  if (summary.status === 'loading') {
    return (
      <>
        {KPI_KEYS.map((key) => (
          <AppPanelCard key={key} size="small" aria-busy>
            <Skeleton active title={false} paragraph={{ rows: 3 }} />
          </AppPanelCard>
        ))}
        <span className="mht-visually-hidden" role="status">
          Özet göstergeler yükleniyor
        </span>
      </>
    )
  }
  return (
    <>
      {kpiCards(summary.data).map((card) => (
        <AppPanelCard key={card.key} size="small">
          <Typography.Text type="secondary">{card.label}</Typography.Text>
          <div className="mht-kpi-value">
            {/* Kart çok daralırsa tutar kısalır; tam değer üzerine gelince görünür. */}
            <span className="mht-kpi-amount" title={card.value}>
              {card.value}
            </span>
          </div>
          <Typography.Text type="secondary" className="mht-kpi-hint">
            {card.hint}
          </Typography.Text>
          {footer(card.key, summary.data)}
        </AppPanelCard>
      ))}
    </>
  )
}
