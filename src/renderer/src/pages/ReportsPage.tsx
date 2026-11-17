import { Button, DatePicker, Segmented, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { ProfitLossReport, ProfitLossRequest } from '@shared/schemas/report'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import './dashboard/dashboard.css'
import {
  type PeriodKey,
  PERIOD_OPTIONS,
  PROFIT_LABELS,
  type ReportState,
  cashBalance,
  customRange,
  loadProfitLoss,
  presetRange,
  profitTone,
  vatLabel
} from './reports/reports-model'

const DATE_FORMAT = 'DD.MM.YYYY'
const PROFIT_TAG_COLOR = { profit: 'success', loss: 'error', neutral: 'default' } as const

interface BalanceRow {
  key: string
  label: string
  amount: number
}

const BALANCE_COLUMNS: ColumnsType<BalanceRow> = [
  { title: 'Kalem', dataIndex: 'label' },
  {
    title: 'Tutar',
    dataIndex: 'amount',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  }
]

function balanceRows(r: ProfitLossReport): BalanceRow[] {
  return [
    { key: 'in', label: 'Toplam tahsilat', amount: r.totalCollections },
    { key: 'out', label: 'Toplam ödeme', amount: r.totalPayments },
    { key: 'net', label: 'Fark (tahsilat - ödeme)', amount: cashBalance(r) }
  ]
}

/** Büyük tutar: kart daralırsa kısalır, tam değer üzerine gelince görünür. */
function KpiValue({ value }: { value: string }): React.JSX.Element {
  return (
    <div className="mht-kpi-value">
      <span className="mht-kpi-amount" title={value}>
        {value}
      </span>
    </div>
  )
}

function KpiCard(props: { label: string; value: string; hint: string }): React.JSX.Element {
  return (
    <AppPanelCard size="small">
      <Typography.Text type="secondary">{props.label}</Typography.Text>
      <KpiValue value={props.value} />
      <Typography.Text type="secondary" className="mht-kpi-hint">
        {props.hint}
      </Typography.Text>
    </AppPanelCard>
  )
}

function ReportBody({ report }: { report: ProfitLossReport }): React.JSX.Element {
  const tone = profitTone(report.grossProfit)
  // Üst sayfanın Space'i bu bileşeni tek öğe sayar; bölümler arası boşluk burada verilir.
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        {formatDate(report.startDate)} - {formatDate(report.endDate)} arası onaylı faturalar ve
        nakit hareketleri
      </Typography.Text>
      <section aria-label="Kar ve zarar özeti" className="mht-dash-kpis">
        <KpiCard
          label="Net satışlar"
          value={formatTL(report.totalSales)}
          hint="Onaylı satış faturaları"
        />
        <KpiCard
          label="Toplam alışlar"
          value={formatTL(report.totalPurchases)}
          hint="Onaylı alış faturaları"
        />
        <AppPanelCard size="small">
          <Typography.Text type="secondary">Brüt kar/zarar</Typography.Text>
          <KpiValue value={formatTL(report.grossProfit)} />
          <Tag color={PROFIT_TAG_COLOR[tone]}>{PROFIT_LABELS[tone]}</Tag>
        </AppPanelCard>
        <KpiCard
          label="Net KDV pozisyonu"
          value={formatTL(report.netVatPosition)}
          hint={`${vatLabel(report.netVatPosition)} · hesaplanan ${formatTL(report.totalVatCollected)} · indirilecek ${formatTL(report.totalVatPaid)}`}
        />
      </section>
      <AppPanelCard title="Tahsilat ve ödeme dengesi">
        <Table<BalanceRow>
          size="small"
          rowKey="key"
          pagination={false}
          columns={BALANCE_COLUMNS}
          scroll={tableScroll(BALANCE_COLUMNS)}
          dataSource={balanceRows(report)}
        />
      </AppPanelCard>
    </Space>
  )
}

/** Raporlar (özet stili): dönem seçimi ve kar/zarar raporu. */
export function ReportsPage(): React.JSX.Element {
  const [period, setPeriod] = useState<PeriodKey>('month')
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: '', to: '' })
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [state, setState] = useState<ReportState>({ status: 'idle' })
  const [lastRange, setLastRange] = useState<ProfitLossRequest | null>(null)

  const run = useCallback(async (range: ProfitLossRequest): Promise<void> => {
    setLastRange(range)
    setState({ status: 'loading' })
    setState(await loadProfitLoss(window.api.report, range))
  }, [])

  const submit = useCallback((): void => {
    if (period === 'custom') {
      const parsed = customRange(custom.from, custom.to)
      if (!parsed.ok) {
        setRangeError(parsed.message)
        return
      }
      setRangeError(null)
      void run(parsed.range)
      return
    }
    setRangeError(null)
    void run(presetRange(period, new Date()))
  }, [period, custom, run])

  return (
    <PanelSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Raporlar
        </Typography.Title>

        <section aria-label="Dönem" className="mht-dash-actions">
          <Segmented<PeriodKey>
            options={[...PERIOD_OPTIONS]}
            value={period}
            onChange={(v) => {
              setPeriod(v)
              setRangeError(null)
            }}
          />
          {period === 'custom' ? (
            <DatePicker.RangePicker
              format={DATE_FORMAT}
              placeholder={['Başlangıç tarihi', 'Bitiş tarihi']}
              aria-label="Tarih aralığı"
              status={rangeError ? 'error' : undefined}
              onChange={(_dates, [from, to]) => {
                setCustom({ from, to })
                setRangeError(null)
              }}
            />
          ) : null}
          <Button type="primary" onClick={submit} loading={state.status === 'loading'}>
            Raporla
          </Button>
        </section>
        {rangeError ? <Typography.Text type="danger">{rangeError}</Typography.Text> : null}

        {state.status === 'idle' ? (
          <EmptyState
            title="Rapor henüz oluşturulmadı"
            description="Dönemi seçip Raporla düğmesine basın"
          />
        ) : state.status === 'loading' ? (
          <LoadingState message="Rapor hazırlanıyor" />
        ) : state.status === 'error' ? (
          <ErrorState
            message={state.message}
            hint="Tekrar deneyin"
            onRetry={
              lastRange
                ? () => {
                    void run(lastRange)
                  }
                : undefined
            }
          />
        ) : state.status === 'empty' ? (
          <EmptyState
            title="Bu dönemde işlem bulunmuyor"
            description="Başka bir dönem seçin veya fatura ve tahsilat girin"
          />
        ) : (
          <ReportBody report={state.report} />
        )}
      </Space>
    </PanelSurface>
  )
}
