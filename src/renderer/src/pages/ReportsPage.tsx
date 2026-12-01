import { DatePicker, Segmented, Space, Table, Tabs, Tag, Typography } from 'antd'
import type { RangePickerProps } from 'antd/es/date-picker'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import type { PeriodReport } from '@shared/schemas/report'
import { formatTL } from '@shared/utils/currency'
import './dashboard/dashboard.css'
import { AgingTab } from './reports/AgingTab'
import {
  type CashRow,
  type InvoiceSideRow,
  type PeriodKey,
  PERIOD_OPTIONS,
  PROFIT_LABELS,
  PROFIT_NOTE,
  type RangeSelection,
  type ReportState,
  cashNet,
  cashRows,
  getRememberedSelection,
  invoiceSideRows,
  loadPeriodReport,
  profitTone,
  rangeLabel,
  rememberSelection,
  resolveSelection,
  todayInTurkey,
  vatLabel
} from './reports/reports-model'

const DATE_FORMAT = 'DD.MM.YYYY'
const PROFIT_TAG_COLOR = { profit: 'success', loss: 'error', neutral: 'default' } as const

const money = (v: number): string => formatTL(v)

const INVOICE_COLUMNS: ColumnsType<InvoiceSideRow> = [
  { title: 'Kalem', dataIndex: 'label', width: TEXT_COLUMN_WIDTH },
  { title: 'KDV hariç', dataIndex: 'net', ...MONEY_COLUMN, render: money },
  { title: 'KDV', dataIndex: 'vat', ...MONEY_COLUMN, render: money },
  { title: 'KDV dahil', dataIndex: 'gross', ...MONEY_COLUMN, render: money },
  { title: 'Fatura', dataIndex: 'invoiceCount', width: 80, align: 'right' }
]

/** Nakit tablosu dar tutar sütunlarıyla: 1440 pikselde "Dönem sonu" kaydırmadan görünür. */
const CASH_MONEY = { ...MONEY_COLUMN, width: 125, render: money } as const

const CASH_COLUMNS: ColumnsType<CashRow> = [
  { title: 'Hesap', dataIndex: 'name', width: 200, ellipsis: true },
  { title: 'Tür', dataIndex: 'typeLabel', width: 64 },
  { title: 'Dönem başı', dataIndex: 'opening', ...CASH_MONEY },
  { title: 'Açılış', dataIndex: 'openingEntries', ...CASH_MONEY },
  { title: 'Giriş', dataIndex: 'inflow', ...CASH_MONEY },
  { title: 'Çıkış', dataIndex: 'outflow', ...CASH_MONEY },
  { title: 'Virman (net)', dataIndex: 'transferNet', ...CASH_MONEY },
  { title: 'Dönem sonu', dataIndex: 'closing', ...CASH_MONEY }
]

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

function KpiCard(props: {
  label: string
  value: string
  hint: string
  tag?: React.ReactNode
}): React.JSX.Element {
  return (
    <AppPanelCard size="small">
      <Typography.Text type="secondary">{props.label}</Typography.Text>
      <KpiValue value={props.value} />
      {props.tag}
      <Typography.Text type="secondary" className="mht-kpi-hint">
        {props.hint}
      </Typography.Text>
    </AppPanelCard>
  )
}

/** Gelir, gider, satış−alış farkı, KDV ve nakit bölümleri; hepsi aynı tarih aralığını kullanır. */
function ReportBody({ report }: { report: PeriodReport }): React.JSX.Element {
  const tone = profitTone(report.profit)
  // Üst sayfanın Space'i bu bileşeni tek öğe sayar; bölümler arası boşluk burada verilir.
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        {rangeLabel(report)} arası onaylı faturalar ve nakit hareketleri
      </Typography.Text>
      <section aria-label="Dönem özeti" className="mht-dash-kpis">
        <KpiCard
          label="Gelir (KDV hariç)"
          value={formatTL(report.income.net)}
          hint={`${String(report.income.invoiceCount)} satış faturası`}
        />
        <KpiCard
          label="Gider (KDV hariç)"
          value={formatTL(report.expense.net)}
          hint={`${String(report.expense.invoiceCount)} alış faturası`}
        />
        <KpiCard
          label="Satış − alış farkı"
          value={formatTL(report.profit)}
          tag={<Tag color={PROFIT_TAG_COLOR[tone]}>{PROFIT_LABELS[tone]}</Tag>}
          hint={PROFIT_NOTE}
        />
        <KpiCard
          label="KDV durumu"
          value={formatTL(report.vat.net)}
          hint={`${vatLabel(report.vat.net)} · hesaplanan ${formatTL(report.vat.collected)} · indirilecek ${formatTL(report.vat.paid)}`}
        />
      </section>
      <AppPanelCard title="Gelir ve gider">
        <Table<InvoiceSideRow>
          size="small"
          rowKey="key"
          pagination={false}
          columns={INVOICE_COLUMNS}
          scroll={tableScroll(INVOICE_COLUMNS)}
          dataSource={invoiceSideRows(report)}
        />
      </AppPanelCard>
      <AppPanelCard
        title="Nakit"
        extra={
          <Typography.Text type="secondary">
            Dönemde net {cashNet(report) >= 0 ? 'giriş' : 'çıkış'}{' '}
            {formatTL(Math.abs(cashNet(report)))} · virman ve açılış hariç
          </Typography.Text>
        }
      >
        <Table<CashRow>
          size="small"
          rowKey="key"
          pagination={false}
          columns={CASH_COLUMNS}
          scroll={tableScroll(CASH_COLUMNS)}
          dataSource={cashRows(report)}
          rowClassName={(row) => (row.isTotal ? 'mht-report-total' : '')}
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
 * Raporlar (özet stili): dönem seçimi ve dönem raporu (FR-43). Dönem değişince rapor kendiliğinden
 * yenilenir; seçim sayfadan çıkıp dönünce korunur ve sayfadaki tüm bölümler bunu kullanır.
 */
function PeriodReportTab(): React.JSX.Element {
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
    void loadPeriodReport(window.api.report, { startDate, endDate }).then((next) => {
      if (!cancelled) setLoaded({ key, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [rangeKey, reloadKey])

  const showCustomHint = selection.period === 'custom' && !resolved.ok
  const customFilled = selection.custom.from !== '' || selection.custom.to !== ''

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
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
        <div style={{ flex: 1 }} />
        {resolved.ok ? (
          <ExportButton
            target={{ list: 'period-report', filters: resolved.range }}
            disabled={state.status !== 'ready'}
          />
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
  )
}

type ReportTab = 'period' | 'aging'
let rememberedTab: ReportTab = 'period'

/**
 * Raporlar (özet stili): dönem raporu (FR-43) ve alacak/borç yaşlandırma (FR-44) sekmeleri. Seçili
 * sekme ve her sekmenin seçimi uygulama açıkken korunur.
 */
export function ReportsPage(): React.JSX.Element {
  const [tab, setTab] = useState<ReportTab>(rememberedTab)
  return (
    <PanelSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Raporlar
        </Typography.Title>
        <Tabs
          activeKey={tab}
          onChange={(key) => {
            rememberedTab = key as ReportTab
            setTab(key as ReportTab)
          }}
          destroyOnHidden
          items={[
            { key: 'period', label: 'Dönem raporu', children: <PeriodReportTab /> },
            { key: 'aging', label: 'Yaşlandırma', children: <AgingTab /> }
          ]}
        />
      </Space>
    </PanelSurface>
  )
}
