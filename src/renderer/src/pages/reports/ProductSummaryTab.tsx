import { CheckCircleOutlined, WarningOutlined } from '@ant-design/icons'
import { Alert, Select, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { StockMovementsModal } from '@renderer/components/products/StockMovementsModal'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { PartyStatusFilter } from '@shared/schemas/party-summary'
import type { ProductRecord } from '@shared/types/product'
import { formatTL } from '@shared/utils/currency'
import { GROSS_PROFIT_NOTE } from '@shared/constants/report-notes'
import { openRecord } from '../dashboard/record-target'
import { PeriodBar, useReportRange } from './PeriodBar'
import {
  PRODUCT_STATUS_OPTIONS,
  type ProductSummaryState,
  type ProductSummaryTableRow,
  getRememberedProductStatus,
  loadProductSummary,
  productSummaryRows,
  productSummaryText,
  rememberProductStatus,
  stockStatus
} from './product-summary-model'

const money = (v: number): string => formatTL(v)
/** Dar sütunlar: 1440 pikselde tüm sütunlar kaydırmadan görünür. */
const QTY = { align: 'right', width: 70 } as const
const SUMMARY_MONEY = { ...MONEY_COLUMN, width: 105 } as const

const STATUS_TAG = {
  negative: { color: 'error', icon: <WarningOutlined /> },
  critical: { color: 'warning', icon: <WarningOutlined /> },
  ok: { color: 'default', icon: <CheckCircleOutlined /> }
} as const

const COLUMNS: ColumnsType<ProductSummaryTableRow> = [
  { title: 'Ürün', dataIndex: 'label', width: 190, ellipsis: true },
  { title: 'Birim', dataIndex: 'unit', width: 64 },
  { title: 'Dönem başı', dataIndex: 'openingStock', ...QTY },
  { title: 'Giriş', dataIndex: 'stockIn', ...QTY },
  { title: 'Çıkış', dataIndex: 'stockOut', ...QTY },
  { title: 'Dönem sonu', dataIndex: 'closingStock', ...QTY, width: 85 },
  {
    title: 'Stok durumu',
    key: 'status',
    width: 100,
    render: (_: unknown, r: ProductSummaryTableRow) => {
      const status = stockStatus(r)
      const tag = STATUS_TAG[status.tone]
      return (
        <Tag
          color={tag.color}
          icon={tag.icon}
          title={r.criticalLevel > 0 ? `Kritik seviye ${String(r.criticalLevel)}` : undefined}
        >
          {status.text}
        </Tag>
      )
    }
  },
  { title: 'Satış miktarı', dataIndex: 'salesQty', ...QTY, width: 85 },
  { title: 'Satış tutarı', dataIndex: 'salesNet', ...SUMMARY_MONEY, render: money },
  { title: 'Alış miktarı', dataIndex: 'purchaseQty', ...QTY, width: 80 },
  { title: 'Alış tutarı', dataIndex: 'purchaseNet', ...SUMMARY_MONEY, render: money },
  { title: 'Satış maliyeti', dataIndex: 'cost', ...SUMMARY_MONEY, render: money },
  {
    title: 'Brüt kâr',
    dataIndex: 'grossProfit',
    ...SUMMARY_MONEY,
    render: (v: number, r: ProductSummaryTableRow) =>
      r.unknownCostNet > 0 ? (
        <span
          title={`Maliyeti kayıtlı olmayan ${formatTL(r.unknownCostNet)} tutarında satış kâra girmedi`}
        >
          {formatTL(v)} (eksik)
        </span>
      ) : (
        formatTL(v)
      )
  }
]

/**
 * Ürün özeti (FR-49): seçilen dönemde ürün bazında stok hareketi (dönem başı, giriş, çıkış, dönem
 * sonu), kritik durum ve satış/alış miktarı ile KDV hariç tutarı. Satıra tıklayınca (veya Enter) stok
 * hareketleri açılır.
 */
export function ProductSummaryTab(): React.JSX.Element {
  const range = useReportRange()
  const { resolved, rangeKey } = range
  const [status, setStatus] = useState<PartyStatusFilter>(getRememberedProductStatus)
  const [loaded, setLoaded] = useState<{ key: string; state: ProductSummaryState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [product, setProduct] = useState<ProductRecord | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const requestKey = `${rangeKey ?? ''}#${status}#${String(reloadKey)}`
  const state: ProductSummaryState =
    loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    if (!rangeKey) return
    const [startDate = '', endDate = ''] = rangeKey.split('|')
    let cancelled = false
    void loadProductSummary(window.api.report, { startDate, endDate, status }).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [rangeKey, status, requestKey])

  const openProduct = (id: number): void => {
    setOpenError(null)
    void openRecord(window.api, { kind: 'product', id }).then((outcome) => {
      if (outcome.ok && outcome.opened.kind === 'product') setProduct(outcome.opened.record)
      else if (!outcome.ok) setOpenError(outcome.message)
    })
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <PeriodBar range={range}>
        <Select
          aria-label="Ürün durumu"
          value={status}
          options={PRODUCT_STATUS_OPTIONS.map((o) => ({ ...o }))}
          onChange={(next) => {
            rememberProductStatus(next)
            setStatus(next)
          }}
          style={{ width: 150 }}
        />
        {resolved.ok ? (
          <ExportButton
            target={{ list: 'product-summary', filters: { ...resolved.range, status } }}
            disabled={state.status !== 'ready'}
          />
        ) : null}
      </PeriodBar>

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

      {!resolved.ok ? null : state.status === 'loading' ? (
        <LoadingState message="Ürün özeti hazırlanıyor" />
      ) : state.status === 'error' ? (
        <ErrorState
          message={state.message}
          hint="Tekrar deneyin"
          onRetry={() => {
            setReloadKey((n) => n + 1)
          }}
        />
      ) : state.report.rows.length === 0 ? (
        <EmptyState
          title="Bu dönemde hareketi veya stoğu olan ürün yok"
          description="Başka bir dönem ya da süzgeç seçin"
        />
      ) : (
        <AppPanelCard
          title="Ürün özeti"
          extra={
            <Typography.Text type="secondary">{productSummaryText(state.report)}</Typography.Text>
          }
        >
          <Table<ProductSummaryTableRow>
            size="small"
            rowKey="key"
            pagination={false}
            columns={COLUMNS}
            scroll={tableScroll(COLUMNS)}
            dataSource={productSummaryRows(state.report)}
            rowClassName={() => 'mht-dash-clickable'}
            onRow={(r) => ({
              onClick: () => {
                openProduct(r.productId)
              },
              tabIndex: 0,
              onKeyDown: (e) => {
                if (e.key === 'Enter') openProduct(r.productId)
              }
            })}
          />
          <Typography.Text type="secondary" className="mht-kpi-hint">
            Stok, stok hareketlerinden hesaplanır (iptal ve sayım düzeltmeleri dahil). Satış ve
            alış, dönemde düzenlenip iptal edilmemiş faturalardır; tutarlar KDV hariçtir.{' '}
            {GROSS_PROFIT_NOTE}
          </Typography.Text>
        </AppPanelCard>
      )}

      <StockMovementsModal
        product={product}
        onClose={() => {
          setProduct(null)
        }}
      />
    </Space>
  )
}
