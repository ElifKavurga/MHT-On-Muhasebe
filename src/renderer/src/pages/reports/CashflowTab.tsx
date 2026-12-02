import { ExclamationCircleOutlined, InfoCircleOutlined, WarningOutlined } from '@ant-design/icons'
import { Alert, Button, Segmented, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { ProjectionItem } from '@shared/schemas/cashflow'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { DashboardRecordModals } from '../dashboard/DashboardRecordModals'
import { type OpenedRecord, openRecord } from '../dashboard/record-target'
import { BalanceChart } from './BalanceChart'
import {
  type CashflowDayRow,
  type CashflowState,
  DAY_FILTER_OPTIONS,
  type DayFilter,
  ITEM_TYPE_LABELS,
  balanceChart,
  cashflowKpis,
  dayRows,
  getRememberedDayFilter,
  isProjectionEmpty,
  loadProjection,
  negativeWarning,
  overdueText,
  rememberDayFilter
} from './cashflow-model'

const money = (v: number): string => formatTL(v)

/** Eksi bakiye durumu: renk + ikon + metin. */
function Balance({ cents }: { cents: number }): React.JSX.Element {
  if (cents >= 0) return <>{money(cents)}</>
  return (
    <Tag color="error" icon={<ExclamationCircleOutlined />} style={{ marginInlineEnd: 0 }}>
      {money(cents)}
    </Tag>
  )
}

const DAY_COLUMNS: ColumnsType<CashflowDayRow> = [
  { title: 'Tarih', dataIndex: 'label', width: 170 },
  { title: 'Gün başı', dataIndex: 'opening', ...MONEY_COLUMN, render: money },
  {
    title: 'Planlı tahsilat',
    dataIndex: 'inflow',
    ...MONEY_COLUMN,
    render: (v: number) => (v === 0 ? '–' : money(v))
  },
  {
    title: 'Planlı ödeme',
    dataIndex: 'outflow',
    ...MONEY_COLUMN,
    render: (v: number) => (v === 0 ? '–' : money(v))
  },
  {
    title: 'Gün sonu',
    dataIndex: 'closing',
    ...MONEY_COLUMN,
    render: (v: number) => <Balance cents={v} />
  },
  {
    title: 'Fatura',
    key: 'count',
    width: 80,
    align: 'right',
    render: (_: unknown, r: CashflowDayRow) => (r.items.length === 0 ? '–' : r.items.length)
  }
]

function ItemTable({
  items,
  onOpen
}: {
  items: ProjectionItem[]
  onOpen: (invoiceId: number) => void
}): React.JSX.Element {
  const columns: ColumnsType<ProjectionItem> = [
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 100,
      render: (t: ProjectionItem['type']) => ITEM_TYPE_LABELS[t]
    },
    {
      title: 'Belge no',
      dataIndex: 'invoiceNumber',
      width: 140,
      render: (v: string | null) => v ?? '–'
    },
    { title: 'Cari', dataIndex: 'partyName', ellipsis: true },
    {
      title: 'Vade',
      key: 'due',
      width: 170,
      render: (_: unknown, r: ProjectionItem) =>
        r.dueDateMissing ? 'Vade yok, peşin sayıldı' : formatDate(r.dueDate)
    },
    { title: 'Kalan', dataIndex: 'amount', ...MONEY_COLUMN, render: money },
    {
      title: '',
      key: 'open',
      width: 110,
      render: (_: unknown, r: ProjectionItem) => (
        <Button
          size="small"
          type="link"
          onClick={() => {
            if (r.invoiceId !== null) onOpen(r.invoiceId)
          }}
          disabled={r.invoiceId === null}
        >
          {r.invoiceId === null ? 'Çek/senet' : 'Faturayı aç'}
        </Button>
      )
    }
  ]
  return (
    <Table<ProjectionItem>
      size="small"
      rowKey={(r) => (r.invoiceId === null ? `c${String(r.chequeId)}` : `i${String(r.invoiceId)}`)}
      pagination={false}
      columns={columns}
      dataSource={items}
    />
  )
}

/**
 * Nakit akışı (FR-46): bugünkü kasa/banka mevcudundan başlayıp açık faturaların vade günlerine göre
 * 30 günlük tahmini bakiye. Bakiye eksiye düşerse uyarı; vadesi geçmişler ayrı gösterilir. Gün
 * satırı açılınca o günün faturaları ve "Faturayı aç".
 */
export function CashflowTab(): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ key: number; state: CashflowState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [filter, setFilter] = useState<DayFilter>(getRememberedDayFilter)
  const [opened, setOpened] = useState<OpenedRecord | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const state: CashflowState = loaded?.key === reloadKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadProjection(window.api.cashflow).then((next) => {
      if (!cancelled) setLoaded({ key: reloadKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const reload = (): void => {
    setReloadKey((n) => n + 1)
  }

  const openInvoice = (id: number): void => {
    setOpenError(null)
    void openRecord(window.api, { kind: 'invoice', id }).then((outcome) => {
      if (outcome.ok) setOpened(outcome.opened)
      else setOpenError(outcome.message)
    })
  }

  const p = state.status === 'ready' ? state.projection : null
  const warning = p ? negativeWarning(p) : null
  const overdue = p ? overdueText(p) : null

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <section aria-label="Nakit akışı seçimi" className="mht-dash-actions">
        <Typography.Text type="secondary">
          {p
            ? `${formatDate(p.startDate)}–${formatDate(p.endDate)}, açık faturaların vade günlerine göre`
            : 'Bugün ve sonraki 30 gün, açık faturaların vade günlerine göre'}
        </Typography.Text>
        <div style={{ flex: 1 }} />
        <ExportButton
          target={{ list: 'cashflow', filters: {} }}
          disabled={state.status !== 'ready'}
        />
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

      {state.status === 'loading' ? (
        <LoadingState message="Nakit akışı hazırlanıyor" />
      ) : state.status === 'error' ? (
        <ErrorState message={state.message} hint="Tekrar deneyin" onRetry={reload} />
      ) : p && isProjectionEmpty(p) ? (
        <EmptyState
          title="Planlı tahsilat veya ödeme yok"
          description="Kasa/banka hareketi ve vadesi gelecek açık fatura girildiğinde tahmin burada görünür"
        />
      ) : p ? (
        <>
          <div className="mht-dash-kpis">
            {cashflowKpis(p).map((k) => (
              <AppPanelCard key={k.key} size="small">
                <Typography.Text type="secondary">{k.label}</Typography.Text>
                <div className="mht-kpi-value">
                  <span className="mht-kpi-amount" title={k.value}>
                    {k.value}
                  </span>
                </div>
                <Typography.Text
                  type={k.negative ? 'danger' : 'secondary'}
                  className="mht-kpi-hint"
                >
                  {k.negative ? (
                    <>
                      <ExclamationCircleOutlined aria-hidden /> Eksi · {k.hint}
                    </>
                  ) : (
                    k.hint
                  )}
                </Typography.Text>
              </AppPanelCard>
            ))}
          </div>

          {warning ? (
            <Alert
              type="error"
              showIcon
              icon={<WarningOutlined />}
              title={warning.title}
              description={warning.description}
            />
          ) : null}
          {overdue ? (
            // Gecikmişler gerçekleşince bakiye eksiye düşüyorsa uyarı, değilse bilgi.
            p.overdue.closingIfSettled < 0 ? (
              <Alert type="warning" showIcon icon={<WarningOutlined />} title={overdue} />
            ) : (
              <Alert type="info" showIcon icon={<InfoCircleOutlined />} title={overdue} />
            )
          ) : null}

          <AppPanelCard title="Günlük tahmini bakiye">
            <BalanceChart chart={balanceChart(p)} />
          </AppPanelCard>

          <AppPanelCard
            title="Gün gün"
            extra={
              <Segmented<DayFilter>
                size="small"
                options={[...DAY_FILTER_OPTIONS]}
                value={filter}
                onChange={(next) => {
                  rememberDayFilter(next)
                  setFilter(next)
                }}
              />
            }
          >
            <Table<CashflowDayRow>
              size="small"
              rowKey="key"
              pagination={false}
              columns={DAY_COLUMNS}
              scroll={tableScroll(DAY_COLUMNS)}
              dataSource={dayRows(p, filter)}
              rowClassName={(r) => (r.isToday ? 'mht-report-total' : '')}
              expandable={{
                rowExpandable: (r) => r.items.length > 0,
                expandedRowRender: (r) => <ItemTable items={r.items} onOpen={openInvoice} />
              }}
            />
            <Typography.Text type="secondary" className="mht-kpi-hint">
              Gün sonu = gün başı + o gün vadesi gelen tahsilatlar − o gün vadesi gelen ödemeler.
              Tutarlar onaylı faturaların kalan tutarıdır; vadesi yazılmamış fatura düzenlendiği gün
              vadeli sayılır. Tahmindir, kesin değildir.
            </Typography.Text>
          </AppPanelCard>
        </>
      ) : null}

      <DashboardRecordModals
        opened={opened}
        onClose={() => {
          setOpened(null)
        }}
        onChanged={reload}
      />
    </Space>
  )
}
