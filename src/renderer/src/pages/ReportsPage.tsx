import { DatePicker, Segmented, Space, Table, Tag, Typography } from 'antd'
import type { RangePickerProps } from 'antd/es/date-picker'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { ProfitLossReport } from '@shared/schemas/report'
import { formatTL } from '@shared/utils/currency'
import './dashboard/dashboard.css'
import {
  type PeriodKey,
  PERIOD_OPTIONS,
  PROFIT_LABELS,
  type RangeSelection,
  type ReportState,
  cashBalance,
  getRememberedSelection,
  loadProfitLoss,
  profitTone,
  rangeLabel,
  rememberSelection,
  resolveSelection,
  todayInTurkey,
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
        {rangeLabel(report)} arası onaylı faturalar ve nakit hareketleri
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

type PickerValue = RangePickerProps['value']

/**
 * Özel aralık seçicisinin değeri (antd'nin kendi tarih nesnesi). Sayfadan çıkıp dönünce seçici boş
 * görünmesin diye seçimle birlikte bellekte tutulur.
 */
let rememberedPickerValue: PickerValue = null

/**
 * Raporlar (özet stili): dönem seçimi ve kâr/zarar raporu. Dönem değişince rapor kendiliğinden
 * yenilenir; seçim sayfadan çıkıp dönünce korunur ve sayfadaki tüm bölümler bunu kullanır.
 */
export function ReportsPage(): React.JSX.Element {
  const [selection, setSelection] = useState<RangeSelection>(getRememberedSelection)
  const [pickerValue, setPickerValue] = useState<PickerValue>(rememberedPickerValue)
  const [loaded, setLoaded] = useState<{ key: string; state: ReportState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const resolved = resolveSelection(selection, todayInTurkey())
  const rangeKey = resolved.ok ? `${resolved.range.startDate}|${resolved.range.endDate}` : null
  const requestKey = `${rangeKey ?? ''}#${String(reloadKey)}`
  // Yükleniyor durumu türetilir: yanıt güncel aralık ve yeniden deneme sayısına ait değilse veri gelmemiştir.
  const state: ReportState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  const select = useCallback((next: RangeSelection): void => {
    rememberSelection(next)
    setSelection(next)
  }, [])

  useEffect(() => {
    if (!rangeKey) return
    const [startDate = '', endDate = ''] = rangeKey.split('|')
    const key = `${rangeKey}#${String(reloadKey)}`
    let cancelled = false
    void loadProfitLoss(window.api.report, { startDate, endDate }).then((next) => {
      if (!cancelled) setLoaded({ key, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [rangeKey, reloadKey])

  const showCustomHint = selection.period === 'custom' && !resolved.ok
  const customFilled = selection.custom.from !== '' || selection.custom.to !== ''

  return (
    <PanelSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Raporlar
        </Typography.Title>

        <section aria-label="Dönem" className="mht-dash-actions">
          <Segmented<PeriodKey>
            options={[...PERIOD_OPTIONS]}
            value={selection.period}
            onChange={(period) => {
              select({ ...selection, period })
            }}
          />
          {selection.period === 'custom' ? (
            <DatePicker.RangePicker
              format={DATE_FORMAT}
              placeholder={['Başlangıç tarihi', 'Bitiş tarihi']}
              aria-label="Tarih aralığı"
              value={pickerValue}
              status={showCustomHint && customFilled ? 'error' : undefined}
              onChange={(dates, [from, to]) => {
                rememberedPickerValue = dates
                setPickerValue(dates)
                select({ ...selection, custom: { from, to } })
              }}
            />
          ) : null}
          {/* Hazır dönemin hangi günleri kapsadığı; özel aralıkta tarihler seçicide görünür. */}
          {resolved.ok && selection.period !== 'custom' ? (
            <Typography.Text type="secondary">{rangeLabel(resolved.range)}</Typography.Text>
          ) : null}
        </section>
        {showCustomHint ? (
          <Typography.Text type={customFilled ? 'danger' : 'secondary'}>
            {resolved.message}
          </Typography.Text>
        ) : null}

        {showCustomHint ? null : state.status === 'loading' ? (
          <LoadingState message="Rapor hazırlanıyor" />
        ) : state.status === 'error' ? (
          <ErrorState
            message={state.message}
            hint="Tekrar deneyin"
            onRetry={() => {
              setReloadKey((n) => n + 1)
            }}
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
