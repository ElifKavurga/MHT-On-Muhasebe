import { Alert, Button, Select, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { AppList } from '@renderer/components/list/AppList'
import type { ListViewState, RowAction } from '@renderer/components/list/list-model'
import { TableSurface } from '@renderer/components/TableSurface'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { useNewRecordShortcut } from '@renderer/components/shortcuts/useNewRecordShortcut'
import { CHEQUE_STATUS_LABELS, type ChequeStatus } from '@shared/constants/cheque'
import type { ChequeRecord } from '@shared/schemas/cheque'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  type ChequeFilters,
  type DirectionFilter,
  type DuePeriod,
  type ListState,
  type StatusFilter,
  DEFAULT_FILTERS,
  DIRECTION_OPTIONS,
  DUE_OPTIONS,
  STATUS_OPTIONS,
  TRANSITION_ACTIONS,
  availableTransitions,
  isOverdue,
  kindDirectionText,
  loadCheques
} from './cheques/cheques-model'
import { todayInTurkey } from './reports/reports-model'
import { ChequeFormModal } from './cheques/ChequeFormModal'
import { ChequeTransitionModal, type TransitionTarget } from './cheques/ChequeTransitionModal'

const STATUS_TAG_COLOR: Partial<Record<ChequeStatus, string>> = {
  COLLECTED: 'success',
  PAID: 'success',
  BOUNCED: 'error'
}

/**
 * Çek/senet (FR-37): alınan ve verilen çek/senet kaydı, vade ve durum süzgeci. Durum renk + metinle
 * gösterilir; vadesi geçmiş açık kayıt ayrıca "Vadesi geçti" etiketi taşır. Tahsil/ciro/karşılıksız
 * işlemleri S7-A4.3'tedir.
 */
export function ChequesPage(): React.JSX.Element {
  const [filters, setFilters] = useState<ChequeFilters>(DEFAULT_FILTERS)
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [transition, setTransition] = useState<TransitionTarget | null>(null)

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setReloadKey((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadCheques(window.api.cheque, filters).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [filters, reloadKey])

  const today = todayInTurkey()
  const change = (patch: Partial<ChequeFilters>): void => {
    setState({ status: 'loading' })
    setFilters((f) => ({ ...f, ...patch }))
  }

  useNewRecordShortcut(() => {
    setFormOpen(true)
  })

  const columns: ColumnsType<ChequeRecord> = [
    {
      title: 'Vade',
      dataIndex: 'dueDate',
      width: LIST_COLUMN_WIDTH.date,
      render: (v: string) => formatDate(v)
    },
    { title: 'Tür', key: 'kind', width: 120, render: (_, c) => kindDirectionText(c) },
    { title: 'Numara', dataIndex: 'documentNumber', width: 110, ellipsis: true },
    { title: 'Cari', dataIndex: 'partyName', ellipsis: true },
    {
      title: 'Banka',
      dataIndex: 'bankName',
      width: 150,
      ellipsis: true,
      responsive: ['xxl'],
      render: (v: string | null) => v ?? '–'
    },
    {
      title: 'Tutar',
      dataIndex: 'amount',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Durum',
      dataIndex: 'status',
      width: 170,
      render: (v: ChequeStatus, c) => (
        <Space size={4}>
          <Tag color={STATUS_TAG_COLOR[v] ?? 'default'}>{CHEQUE_STATUS_LABELS[v]}</Tag>
          {isOverdue(c, today) ? <Tag color="warning">Vadesi geçti</Tag> : null}
        </Space>
      )
    },
    {
      title: 'Açıklama',
      dataIndex: 'description',
      width: 200,
      ellipsis: true,
      responsive: ['xxl'],
      render: (v: string | null) => v ?? '–'
    }
  ]

  const rowActions = (c: ChequeRecord): RowAction<ChequeRecord>[] =>
    availableTransitions(c).map((to) => ({
      key: to,
      label: TRANSITION_ACTIONS[to],
      danger: to === 'BOUNCED' || to === 'CANCELLED',
      onSelect: () => {
        setTransition({ cheque: c, to })
      }
    }))

  const listState: ListViewState<ChequeRecord> =
    state.status === 'ready'
      ? { status: 'ready', items: state.data.items, total: state.data.items.length }
      : state

  return (
    <TableSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Çek/senet
        </Typography.Title>
        <AppTableCard>
          <section aria-label="Çek/senet süzgeci" className="mht-list-toolbar">
            <Select<DirectionFilter>
              aria-label="Yön"
              style={{ width: 170 }}
              value={filters.direction}
              options={DIRECTION_OPTIONS}
              onChange={(direction) => {
                change({ direction })
              }}
            />
            <Select<StatusFilter>
              aria-label="Durum"
              style={{ width: 160 }}
              value={filters.status}
              options={STATUS_OPTIONS}
              onChange={(status) => {
                change({ status })
              }}
            />
            <Select<DuePeriod>
              aria-label="Vade"
              style={{ width: 190 }}
              value={filters.due}
              options={DUE_OPTIONS}
              onChange={(due) => {
                change({ due })
              }}
            />
            {state.status === 'ready' ? (
              <Typography.Text type="secondary">
                {String(state.data.items.length)} kayıt · toplam {formatTL(state.data.total)}
              </Typography.Text>
            ) : null}
            <div style={{ flex: 1 }} />
            <Button
              type="primary"
              onClick={() => {
                setFormOpen(true)
              }}
            >
              Çek/senet ekle
            </Button>
          </section>
          {notice ? (
            <Alert
              type="success"
              showIcon
              closable={{
                onClose: () => {
                  setNotice(null)
                }
              }}
              title={notice}
              style={{ margin: '0 12px 12px' }}
            />
          ) : null}
          <AppList<ChequeRecord>
            state={listState}
            columns={columns}
            rowKey="id"
            actions={rowActions}
            rowLabel={(c) => c.documentNumber}
            labels={{
              loading: 'Çek/senet kayıtları yükleniyor',
              emptyTitle: 'Henüz çek veya senet yok',
              emptyHint: 'Alınan veya verilen çek/senet eklemek için üstteki düğmeyi kullanın',
              emptyFilteredTitle: 'Süzgece uyan kayıt yok',
              emptyFilteredHint: 'Süzgeci değiştirin veya temizleyin',
              totalNoun: 'kayıt',
              errorHint: 'Tekrar deneyin'
            }}
            onRetry={reload}
          />
        </AppTableCard>
      </Space>
      <ChequeTransitionModal
        target={transition}
        onClose={() => {
          setTransition(null)
        }}
        onSaved={(text) => {
          setTransition(null)
          setNotice(text)
          reload()
        }}
      />
      <ChequeFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false)
        }}
        onSaved={() => {
          setFormOpen(false)
          setNotice('Çek/senet kaydedildi')
          reload()
        }}
      />
    </TableSurface>
  )
}
