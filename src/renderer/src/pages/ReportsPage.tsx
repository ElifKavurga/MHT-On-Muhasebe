import { Space, Table, Tabs, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import type { PeriodReport } from '@shared/schemas/report'
import { formatTL } from '@shared/utils/currency'
import './dashboard/dashboard.css'
import { AgingTab } from './reports/AgingTab'
import { CashflowTab } from './reports/CashflowTab'
import { PartySummaryTab } from './reports/PartySummaryTab'
import { PeriodBar, useReportRange } from './reports/PeriodBar'
import { ProductSummaryTab } from './reports/ProductSummaryTab'
import {
  type CashRow,
  type InvoiceSideRow,
  PROFIT_LABELS,
  GROSS_PROFIT_NOTE,
  PROFIT_NOTE,
  type ReportState,
  cashNet,
  cashRows,
  invoiceSideRows,
  loadPeriodReport,
  marginText,
  profitTone,
  rangeLabel,
  vatLabel
} from './reports/reports-model'

const PROFIT_TAG_COLOR = { profit: 'success', loss: 'error', neutral: 'default' } as const

const money = (v: number): string => formatTL(v)

const INVOICE_COLUMNS: ColumnsType<InvoiceSideRow> = [
  { title: 'Kalem', dataIndex: 'label', width: TEXT_COLUMN_WIDTH },
  { title: 'KDV hariç', dataIndex: 'net', ...MONEY_COLUMN, render: money },
  { title: 'KDV', dataIndex: 'vat', ...MONEY_COLUMN, render: money },
  { title: 'KDV dahil', dataIndex: 'gross', ...MONEY_COLUMN, render: money },
  { title: 'Adet', dataIndex: 'invoiceCount', width: 80, align: 'right' }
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
        {rangeLabel(report)} arası onaylı faturalar, fatura dışı gelir/gider ve nakit hareketleri
      </Typography.Text>
      <section aria-label="Dönem özeti" className="mht-dash-kpis mht-dash-kpis--five">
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
          label="Gelir − gider farkı"
          value={formatTL(report.profit)}
          tag={<Tag color={PROFIT_TAG_COLOR[tone]}>{PROFIT_LABELS[tone]}</Tag>}
          hint={PROFIT_NOTE}
        />
        <KpiCard
          label="Brüt kâr (satış)"
          value={formatTL(report.grossProfit.profit)}
          hint={`Net satış ${formatTL(report.grossProfit.salesNet)} − maliyet ${formatTL(report.grossProfit.cost)} · marj ${marginText(report.grossProfit.profit, report.grossProfit.salesNet)}${
            report.grossProfit.unknownNet > 0
              ? ` · maliyeti kayıtlı olmayan satış ${formatTL(report.grossProfit.unknownNet)} dışarıda`
              : ''
          }. ${GROSS_PROFIT_NOTE}`}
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

/**
 * Dönem raporu (FR-43). Dönem değişince rapor kendiliğinden yenilenir; seçim tüm sekmelerde ortaktır
 * ve sayfadan çıkıp dönünce korunur.
 */
function PeriodReportTab(): React.JSX.Element {
  const range = useReportRange()
  const { resolved, rangeKey } = range
  const [loaded, setLoaded] = useState<{ key: string; state: ReportState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = `${rangeKey ?? ''}#${String(reloadKey)}`
  // Yükleniyor durumu türetilir: yanıt güncel aralık ve yeniden deneme sayısına ait değilse veri gelmemiştir.
  const state: ReportState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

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

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <PeriodBar range={range}>
        {resolved.ok ? (
          <Space size="small">
            <PrintButton
              document={{ document: 'period-report', filters: resolved.range }}
              disabled={state.status !== 'ready'}
            />
            <ExportButton
              target={{ list: 'period-report', filters: resolved.range }}
              disabled={state.status !== 'ready'}
            />
          </Space>
        ) : null}
      </PeriodBar>

      {!resolved.ok ? null : state.status === 'loading' ? (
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

type ReportTab = 'period' | 'party' | 'product' | 'aging' | 'cashflow'
let rememberedTab: ReportTab = 'period'

/**
 * Raporlar (özet stili): dönem raporu (FR-43), cari ve ürün özeti (FR-49), alacak/borç yaşlandırma
 * (FR-44) ve 30 günlük nakit akışı (FR-46) sekmeleri. Seçili sekme ve her sekmenin seçimi uygulama
 * açıkken korunur.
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
            { key: 'party', label: 'Cari özeti', children: <PartySummaryTab /> },
            { key: 'product', label: 'Ürün özeti', children: <ProductSummaryTab /> },
            { key: 'aging', label: 'Yaşlandırma', children: <AgingTab /> },
            { key: 'cashflow', label: 'Nakit akışı', children: <CashflowTab /> }
          ]}
        />
      </Space>
    </PanelSurface>
  )
}
