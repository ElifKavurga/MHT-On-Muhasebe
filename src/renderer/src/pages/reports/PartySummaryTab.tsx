import { Alert, Select, Space, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { CustomerDetailModal } from '@renderer/components/customers/CustomerDetailModal'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { openRecord } from '../dashboard/record-target'
import { PeriodBar, useReportRange } from './PeriodBar'
import {
  PARTY_STATUS_OPTIONS,
  PARTY_TYPE_FILTER_OPTIONS,
  type PartyFilters,
  type PartySummaryState,
  type PartySummaryTableRow,
  getRememberedPartyFilters,
  loadPartySummary,
  partySummaryRequest,
  partySummaryRows,
  partySummaryText,
  rememberPartyFilters
} from './party-summary-model'

const money = (v: number): string => formatTL(v)
/** Dar tutar sütunları: 1440 pikselde tüm sütunlar kaydırmadan görünür. */
const SUMMARY_MONEY = { ...MONEY_COLUMN, width: 112 } as const

const COLUMNS: ColumnsType<PartySummaryTableRow> = [
  { title: 'Cari', dataIndex: 'label', width: 200, ellipsis: true },
  { title: 'Dönem başı', dataIndex: 'opening', ...SUMMARY_MONEY, render: money },
  { title: 'Borç', dataIndex: 'debit', ...SUMMARY_MONEY, render: money },
  { title: 'Alacak', dataIndex: 'credit', ...SUMMARY_MONEY, render: money },
  { title: 'Dönem sonu', dataIndex: 'closing', ...SUMMARY_MONEY, render: money },
  { title: 'Satış', dataIndex: 'sales', ...SUMMARY_MONEY, render: money },
  { title: 'Alış', dataIndex: 'purchases', ...SUMMARY_MONEY, render: money },
  { title: 'Tahsilat', dataIndex: 'collections', ...SUMMARY_MONEY, render: money },
  { title: 'Ödeme', dataIndex: 'payments', ...SUMMARY_MONEY, render: money }
]

/**
 * Cari özeti (FR-49): seçilen dönemde cari bazında dönem başı/sonu bakiye, borç, alacak, satış, alış,
 * tahsilat ve ödeme. Bakiye cari ekstresiyle aynı hareketlerden gelir; satıra tıklayınca (veya Enter)
 * cari detayı açılır.
 */
export function PartySummaryTab(): React.JSX.Element {
  const range = useReportRange()
  const { resolved, rangeKey } = range
  const [filters, setFilters] = useState<PartyFilters>(getRememberedPartyFilters)
  const [loaded, setLoaded] = useState<{ key: string; state: PartySummaryState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [party, setParty] = useState<AccountPartyRecord | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const requestKey = `${rangeKey ?? ''}#${filters.type}#${filters.status}#${String(reloadKey)}`
  const state: PartySummaryState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    if (!rangeKey) return
    const [startDate = '', endDate = ''] = rangeKey.split('|')
    let cancelled = false
    void loadPartySummary(
      window.api.report,
      partySummaryRequest({ startDate, endDate }, filters)
    ).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [rangeKey, filters, requestKey])

  const changeFilters = (next: PartyFilters): void => {
    rememberPartyFilters(next)
    setFilters(next)
  }

  const openParty = (id: number): void => {
    setOpenError(null)
    void openRecord(window.api, { kind: 'party', id }).then((outcome) => {
      if (outcome.ok && outcome.opened.kind === 'party') setParty(outcome.opened.record)
      else if (!outcome.ok) setOpenError(outcome.message)
    })
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <PeriodBar range={range}>
        <Select
          aria-label="Cari türü"
          value={filters.type}
          options={PARTY_TYPE_FILTER_OPTIONS.map((o) => ({ ...o }))}
          onChange={(type) => {
            changeFilters({ ...filters, type })
          }}
          style={{ width: 190 }}
        />
        <Select
          aria-label="Cari durumu"
          value={filters.status}
          options={PARTY_STATUS_OPTIONS.map((o) => ({ ...o }))}
          onChange={(status) => {
            changeFilters({ ...filters, status })
          }}
          style={{ width: 150 }}
        />
        {resolved.ok ? (
          <ExportButton
            target={{
              list: 'party-summary',
              filters: partySummaryRequest(resolved.range, filters)
            }}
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
        <LoadingState message="Cari özeti hazırlanıyor" />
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
          title="Bu dönemde hareketi veya bakiyesi olan cari yok"
          description="Başka bir dönem ya da süzgeç seçin"
        />
      ) : (
        <AppPanelCard
          title="Cari özeti"
          extra={
            <Typography.Text type="secondary">{partySummaryText(state.report)}</Typography.Text>
          }
        >
          <Table<PartySummaryTableRow>
            size="small"
            rowKey="key"
            pagination={false}
            columns={COLUMNS}
            scroll={tableScroll(COLUMNS)}
            dataSource={partySummaryRows(state.report)}
            rowClassName={(r) => (r.isTotal ? 'mht-report-total' : 'mht-dash-clickable')}
            onRow={(r) =>
              r.isTotal
                ? {}
                : {
                    onClick: () => {
                      openParty(r.accountPartyId)
                    },
                    tabIndex: 0,
                    onKeyDown: (e) => {
                      if (e.key === 'Enter') openParty(r.accountPartyId)
                    }
                  }
            }
          />
          <Typography.Text type="secondary" className="mht-kpi-hint">
            Bakiye artıysa cari borçludur (alacağımız), eksiyse biz borçluyuz. Borç ve alacak cari
            ekstresiyle aynı hareketlerdir; iptal edilen fatura hem borçta hem alacakta görünür.
            Satış ve alış yalnızca dönemde düzenlenip iptal edilmemiş faturalardır (KDV dahil).
          </Typography.Text>
        </AppPanelCard>
      )}

      <CustomerDetailModal
        party={party}
        onClose={() => {
          setParty(null)
        }}
      />
    </Space>
  )
}
