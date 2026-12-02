import { DatePicker, Select, Space, Table, Typography } from 'antd'
import type { DatePickerProps } from 'antd/es/date-picker'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import { MAX_PAGE_SIZE } from '@shared/schemas/account-party'
import type { CashAccountRecord } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { displayDateToIso, todayInTurkey } from '../reports/reports-model'
import {
  type AccountRow,
  type BreakdownRow,
  type CashDaySelection,
  type CashDayState,
  type MovementRow,
  accountOptions,
  accountRows,
  breakdownRows,
  daySummaryText,
  getRememberedCashDay,
  loadCashDay,
  movementRows,
  rememberCashDay,
  toRequest
} from './cash-day-model'

const DATE_FORMAT = 'DD.MM.YYYY'
const money = (v: number): string => formatTL(v)
const moneyOrDash = (v: number | null): string => (v === null || v === 0 ? '–' : formatTL(v))

const ACCOUNT_COLUMNS: ColumnsType<AccountRow> = [
  { title: 'Hesap', dataIndex: 'name', width: 240, ellipsis: true },
  { title: 'Gün başı', dataIndex: 'opening', ...MONEY_COLUMN, render: money },
  { title: 'Giriş', dataIndex: 'inflow', ...MONEY_COLUMN, render: moneyOrDash },
  { title: 'Çıkış', dataIndex: 'outflow', ...MONEY_COLUMN, render: moneyOrDash },
  { title: 'Gün sonu', dataIndex: 'closing', ...MONEY_COLUMN, render: money },
  { title: 'Hareket', dataIndex: 'movementCount', width: 90, align: 'right' }
]

const BREAKDOWN_COLUMNS: ColumnsType<BreakdownRow> = [
  { title: 'Tür', dataIndex: 'label', width: 200 },
  {
    title: 'Giriş',
    key: 'in',
    ...MONEY_COLUMN,
    render: (_: unknown, r: BreakdownRow) => (r.direction === 'in' ? money(r.amount) : '–')
  },
  {
    title: 'Çıkış',
    key: 'out',
    ...MONEY_COLUMN,
    render: (_: unknown, r: BreakdownRow) => (r.direction === 'out' ? money(r.amount) : '–')
  }
]

/** Dar tutar sütunları: hareket tablosu 1440 pikselde kaydırmadan sığar. */
const DAY_MONEY = { ...MONEY_COLUMN, width: 125 } as const

const MOVEMENT_COLUMNS: ColumnsType<MovementRow> = [
  { title: 'Saat', dataIndex: 'time', width: 60 },
  { title: 'Hesap', dataIndex: 'accountName', width: 150, ellipsis: true },
  { title: 'Tür', dataIndex: 'kindLabel', width: 130 },
  { title: 'Cari / karşı hesap', dataIndex: 'counterparty', width: 190, ellipsis: true },
  {
    title: 'Açıklama',
    dataIndex: 'description',
    width: 170,
    ellipsis: true,
    render: (v: string | null) => v ?? ''
  },
  {
    title: 'Giriş',
    key: 'in',
    ...DAY_MONEY,
    render: (_: unknown, r: MovementRow) => (r.type === 'IN' ? money(r.amount) : '–')
  },
  {
    title: 'Çıkış',
    key: 'out',
    ...DAY_MONEY,
    render: (_: unknown, r: MovementRow) => (r.type === 'OUT' ? money(r.amount) : '–')
  },
  { title: 'Bakiye', dataIndex: 'runningBalance', ...DAY_MONEY, render: money }
]

type PickerValue = Exclude<DatePickerProps['value'], unknown[]>
/** Tarih seçicinin değeri sekmeden çıkıp dönünce korunur. */
let rememberedPicker: PickerValue = null

/**
 * Gün sonu kasa raporu (FR-35): seçilen gün (varsayılan bugün) ve hesap (varsayılan tüm hesaplar) için
 * hesap bazında gün başı, giriş, çıkış ve gün sonu; tür kırılımı; günün hareketleri ve her hareketten
 * sonraki hesap bakiyesi. Bakiyeler hareketlerden türetilir.
 */
export function CashDayTab(): React.JSX.Element {
  const [selection, setSelection] = useState<CashDaySelection>(getRememberedCashDay)
  const [picker, setPicker] = useState<PickerValue>(rememberedPicker)
  const [accounts, setAccounts] = useState<CashAccountRecord[]>([])
  const [loaded, setLoaded] = useState<{ key: string; state: CashDayState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const request = toRequest(selection, todayInTurkey())
  const requestKey = JSON.stringify([request, reloadKey])
  const state: CashDayState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  const select = useCallback((next: CashDaySelection): void => {
    rememberCashDay(next)
    setSelection(next)
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.api.cashAccount
      .list({ isActive: 'all', page: 1, pageSize: MAX_PAGE_SIZE })
      .then((result) => {
        if (!cancelled && result.ok) setAccounts(result.data.items)
      })
      .catch(() => {
        // Hesap listesi gelmezse yalnızca "Tüm hesaplar" seçilebilir; rapor yine yüklenir.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const { date, cashAccountId } = request
  useEffect(() => {
    let cancelled = false
    const next = { date, cashAccountId }
    const key = JSON.stringify([next, reloadKey])
    void loadCashDay(window.api.report, next).then((state) => {
      if (!cancelled) setLoaded({ key, state })
    })
    return () => {
      cancelled = true
    }
  }, [date, cashAccountId, reloadKey])

  const report = state.status === 'ready' ? state.report : null
  const movements = report ? movementRows(report) : []
  const kinds = report ? breakdownRows(report) : []

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <AppTableCard>
        <section aria-label="Gün sonu seçimi" className="mht-list-toolbar">
          <DatePicker
            format={DATE_FORMAT}
            aria-label="Rapor günü"
            style={{ width: 190 }}
            placeholder={`Bugün (${formatDate(todayInTurkey())})`}
            value={picker}
            onChange={(value, text) => {
              const single = Array.isArray(value) ? null : value
              rememberedPicker = single
              setPicker(single)
              const iso = typeof text === 'string' ? displayDateToIso(text) : null
              select({ ...selection, date: iso })
            }}
          />
          <Select<number>
            aria-label="Hesap"
            style={{ width: 240 }}
            value={selection.accountId}
            options={accountOptions(accounts)}
            onChange={(accountId) => {
              select({ ...selection, accountId })
            }}
          />
          {report ? (
            <Typography.Text type="secondary">{daySummaryText(report)}</Typography.Text>
          ) : null}
          <div style={{ flex: 1 }} />
          <PrintButton
            document={{ document: 'cash-day', filters: request }}
            disabled={state.status !== 'ready'}
          />
          <ExportButton
            target={{ list: 'cash-day', filters: request }}
            disabled={state.status !== 'ready'}
          />
        </section>
      </AppTableCard>

      {state.status === 'loading' ? (
        <LoadingState message="Gün sonu raporu hazırlanıyor" />
      ) : state.status === 'error' ? (
        <ErrorState
          message={state.message}
          hint="Tekrar deneyin"
          onRetry={() => {
            setReloadKey((n) => n + 1)
          }}
        />
      ) : report && report.accounts.length === 0 ? (
        <EmptyState
          title="Henüz kasa veya banka hesabı bulunmuyor"
          description="Hesaplar sekmesinden kasa, banka veya POS hesabı ekleyin"
        />
      ) : report ? (
        <>
          <AppTableCard title="Hesaplar">
            <Table<AccountRow>
              size="small"
              rowKey="key"
              pagination={false}
              columns={ACCOUNT_COLUMNS}
              scroll={tableScroll(ACCOUNT_COLUMNS)}
              dataSource={accountRows(report)}
              rowClassName={(r) => (r.isTotal ? 'mht-report-total' : '')}
            />
          </AppTableCard>

          <AppTableCard title="Hareketler">
            {movements.length === 0 ? (
              <EmptyState
                title="Bu gün hareket yok"
                description="Gün sonu bakiyesi gün başı bakiyesiyle aynı"
              />
            ) : (
              <>
                <Table<BreakdownRow>
                  size="small"
                  rowKey="kind"
                  pagination={false}
                  columns={BREAKDOWN_COLUMNS}
                  dataSource={kinds}
                  style={{ maxWidth: 560, margin: '8px 12px 12px' }}
                />
                <Table<MovementRow>
                  size="small"
                  rowKey="id"
                  pagination={false}
                  columns={MOVEMENT_COLUMNS}
                  scroll={tableScroll(MOVEMENT_COLUMNS)}
                  dataSource={movements}
                />
              </>
            )}
            <Typography.Paragraph
              type="secondary"
              className="mht-kpi-hint"
              style={{ margin: 0, padding: '8px 12px' }}
            >
              Gün başı, seçilen günden önceki tüm hareketlerdir; gün sonu = gün başı + giriş −
              çıkış. Bakiye sütunu, hareketten sonraki hesap bakiyesidir. Virman toplamı
              değiştirmez.
            </Typography.Paragraph>
          </AppTableCard>
        </>
      ) : null}
    </Space>
  )
}
