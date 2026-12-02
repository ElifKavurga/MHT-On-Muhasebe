import { ClockCircleOutlined, ExclamationCircleOutlined } from '@ant-design/icons'
import { Alert, DatePicker, Segmented, Space, Table, Tag, Typography } from 'antd'
import type { DatePickerProps } from 'antd/es/date-picker'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { CustomerDetailModal } from '@renderer/components/customers/CustomerDetailModal'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import { AGING_BUCKETS, type AgingSide } from '@shared/schemas/aging'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { openRecord } from '../dashboard/record-target'
import {
  AGING_BUCKET_LABELS,
  AGING_SIDE_OPTIONS,
  type AgingSelection,
  type AgingState,
  type AgingTableRow,
  agingSummaryText,
  agingTableRows,
  getRememberedAging,
  loadAging,
  overdueStatus,
  rememberAging
} from './aging-model'
import { displayDateToIso, todayInTurkey } from './reports-model'

const DATE_FORMAT = 'DD.MM.YYYY'
const money = (v: number): string => formatTL(v)
/** Dar tutar sütunları: 1440 pikselde tüm sütunlar kaydırmadan görünür. */
const AGING_MONEY = { ...MONEY_COLUMN, width: 105 } as const

const STATUS_TAG = {
  overdue: { color: 'error', icon: <ExclamationCircleOutlined /> },
  onTime: { color: 'default', icon: <ClockCircleOutlined /> },
  none: { color: 'default', icon: null }
} as const

const COLUMNS: ColumnsType<AgingTableRow> = [
  { title: 'Cari', dataIndex: 'name', width: 210, ellipsis: true },
  ...AGING_BUCKETS.map((b) => ({
    title: AGING_BUCKET_LABELS[b],
    key: b,
    ...AGING_MONEY,
    render: (_: unknown, r: AgingTableRow) => money(r.buckets[b])
  })),
  { title: 'Avans', dataIndex: 'advance', ...AGING_MONEY, render: money },
  { title: 'Toplam', dataIndex: 'total', ...AGING_MONEY, render: money },
  {
    title: 'En eski gecikme',
    dataIndex: 'maxDaysOverdue',
    width: 135,
    render: (_: unknown, r: AgingTableRow) => {
      if (r.isTotal) return null
      const status = overdueStatus(r.maxDaysOverdue)
      const tag = STATUS_TAG[status.tone]
      return (
        <Tag color={tag.color} icon={tag.icon}>
          {status.text}
        </Tag>
      )
    }
  }
]

/** Tek tarih (çoklu seçim kullanılmıyor). */
type PickerValue = Exclude<DatePickerProps['value'], unknown[]>
/** Rapor tarihi seçicisinin değeri (antd'nin kendi tarih nesnesi); sekmeden çıkıp dönünce korunur. */
let rememberedPicker: PickerValue = null

/**
 * Alacak/borç yaşlandırma (FR-44): rapor tarihi (varsayılan bugün), taraf seçimi, cari bazında gecikme
 * dilimleri, avans ve toplam. Satıra tıklayınca (veya Enter) cari detayı açılır.
 */
export function AgingTab(): React.JSX.Element {
  const [selection, setSelection] = useState<AgingSelection>(getRememberedAging)
  const [picker, setPicker] = useState<PickerValue>(rememberedPicker)
  const [loaded, setLoaded] = useState<{ key: string; state: AgingState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [party, setParty] = useState<AccountPartyRecord | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const asOfDate = selection.asOfDate ?? todayInTurkey()
  const requestKey = `${asOfDate}#${String(reloadKey)}`
  const state: AgingState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  const select = useCallback((next: AgingSelection): void => {
    rememberAging(next)
    setSelection(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadAging(window.api.report, asOfDate).then((next) => {
      if (!cancelled) setLoaded({ key: `${asOfDate}#${String(reloadKey)}`, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [asOfDate, reloadKey])

  const openParty = (id: number): void => {
    setOpenError(null)
    void openRecord(window.api, { kind: 'party', id }).then((outcome) => {
      if (outcome.ok && outcome.opened.kind === 'party') setParty(outcome.opened.record)
      else if (!outcome.ok) setOpenError(outcome.message)
    })
  }

  const side = selection.side
  const sideReport = state.status === 'ready' ? state.report[side] : null

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <section aria-label="Yaşlandırma seçimi" className="mht-dash-actions">
        <Segmented<AgingSide>
          options={[...AGING_SIDE_OPTIONS]}
          value={side}
          onChange={(next) => {
            select({ ...selection, side: next })
          }}
        />
        <DatePicker
          format={DATE_FORMAT}
          aria-label="Rapor tarihi"
          style={{ width: 190 }}
          placeholder={`Bugün (${formatDate(todayInTurkey())})`}
          value={picker}
          onChange={(value, text) => {
            const single = Array.isArray(value) ? null : value
            rememberedPicker = single
            setPicker(single)
            const iso = typeof text === 'string' ? displayDateToIso(text) : null
            select({ ...selection, asOfDate: iso })
          }}
        />
        <Typography.Text type="secondary">
          {formatDate(asOfDate)} itibarıyla, vade tarihine göre gecikme
        </Typography.Text>
        <div style={{ flex: 1 }} />
        <PrintButton
          document={{ document: 'aging', filters: { asOfDate }, side }}
          disabled={state.status !== 'ready'}
        />
        <ExportButton
          target={{ list: 'aging', filters: { asOfDate } }}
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
        <LoadingState message="Yaşlandırma hazırlanıyor" />
      ) : state.status === 'error' ? (
        <ErrorState
          message={state.message}
          hint="Tekrar deneyin"
          onRetry={() => {
            setReloadKey((n) => n + 1)
          }}
        />
      ) : sideReport && sideReport.rows.length === 0 ? (
        <EmptyState
          title={side === 'receivable' ? 'Açık alacak yok' : 'Açık borç yok'}
          description="Bu tarihte kalanı olan onaylı fatura veya avans bulunmuyor"
        />
      ) : sideReport ? (
        <AppPanelCard
          title={side === 'receivable' ? 'Alacak yaşlandırma' : 'Borç yaşlandırma'}
          extra={
            <Typography.Text type="secondary">{agingSummaryText(side, sideReport)}</Typography.Text>
          }
        >
          <Table<AgingTableRow>
            size="small"
            rowKey="key"
            pagination={false}
            columns={COLUMNS}
            scroll={tableScroll(COLUMNS)}
            dataSource={agingTableRows(sideReport)}
            rowClassName={(r) => (r.isTotal ? 'mht-report-total' : 'mht-dash-clickable')}
            onRow={(r) => {
              const id = r.accountPartyId
              if (id === null) return {}
              return {
                onClick: () => {
                  openParty(id)
                },
                tabIndex: 0,
                onKeyDown: (e) => {
                  if (e.key === 'Enter') openParty(id)
                }
              }
            }}
          />
          <Typography.Text type="secondary" className="mht-kpi-hint">
            Faturaya bağlanmamış tahsilat ve ödemeler en eski faturadan başlayarak düşülür; artan
            kısım avanstır. Vade tarihi yazılmamış fatura düzenlendiği gün vadeli sayılır.
          </Typography.Text>
        </AppPanelCard>
      ) : null}

      <CustomerDetailModal
        party={party}
        onClose={() => {
          setParty(null)
        }}
      />
    </Space>
  )
}
