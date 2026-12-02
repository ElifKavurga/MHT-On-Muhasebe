import { Descriptions, Table } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { CashMovementItem } from '@shared/schemas/cash-movement'
import type { CashAccountRecord } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  CASH_MOVEMENTS_PAGE_SIZE,
  type CashMovementsState,
  directionAmount,
  loadCashMovements
} from './cash-movements-model'

interface CashMovementsModalProps {
  /** `null` ise pencere kapalıdır. */
  account: CashAccountRecord | null
  onClose: () => void
}

const COLUMNS: ColumnsType<CashMovementItem> = [
  { title: 'Tarih', dataIndex: 'date', width: 100, render: (v: string) => formatDate(v) },
  {
    title: 'Cari',
    dataIndex: 'accountPartyName',
    width: 180,
    ellipsis: true,
    render: (v: string | null) => v ?? '—'
  },
  {
    title: 'Açıklama',
    dataIndex: 'description',
    width: 180,
    ellipsis: true,
    render: (v: string | null) => v ?? '—'
  },
  {
    title: 'Giriş',
    key: 'in',
    ...MONEY_COLUMN,
    render: (_: unknown, record) => {
      const v = directionAmount(record, 'IN')
      return v === null ? '—' : formatTL(v)
    }
  },
  {
    title: 'Çıkış',
    key: 'out',
    ...MONEY_COLUMN,
    render: (_: unknown, record) => {
      const v = directionAmount(record, 'OUT')
      return v === null ? '—' : formatTL(v)
    }
  },
  {
    title: 'Bakiye',
    dataIndex: 'runningBalance',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  }
]

/** Kasa/banka hesabının giriş ve çıkış hareketleri ile yürüyen bakiyesi (salt okunur). */
export function CashMovementsModal({
  account,
  onClose
}: CashMovementsModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={account !== null}
      title={account ? `Kasa/banka hareketleri: ${account.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={860}
    >
      {account ? (
        <>
          <Descriptions size="small" column={1} bordered style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Güncel bakiye">{formatTL(account.balance)}</Descriptions.Item>
          </Descriptions>
          <MovementList accountId={account.id} />
        </>
      ) : null}
    </ExpandableModal>
  )
}

function MovementList({ accountId }: { accountId: number }): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: CashMovementsState } | null>(null)

  // Yükleniyor durumu istek anahtarından türetilir; eski yanıt yok sayılır.
  const requestKey = JSON.stringify([accountId, page, reloadKey])
  const state: CashMovementsState =
    loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadCashMovements(window.api.cashMovement, accountId, page).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [accountId, page, requestKey])

  switch (state.status) {
    case 'loading':
      return <LoadingState message="Hareketler yükleniyor" />
    case 'error':
      return (
        <ErrorState
          message={state.message}
          hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
          onRetry={() => {
            setReloadKey((n) => n + 1)
          }}
        />
      )
    case 'empty':
      return (
        <EmptyState
          title="Bu hesap için hareket yok"
          description="Cariler sayfasından tahsilat veya ödeme kaydedince burada listelenir"
        />
      )
    case 'ready':
      return (
        <Table<CashMovementItem>
          size="small"
          rowKey="id"
          scroll={tableScroll(COLUMNS)}
          columns={COLUMNS}
          dataSource={state.items}
          pagination={{
            current: page,
            pageSize: CASH_MOVEMENTS_PAGE_SIZE,
            total: state.total,
            showSizeChanger: false,
            showTotal: (total) => `Toplam ${String(total)} hareket`
          }}
          onChange={(pagination) => {
            setPage(pagination.current ?? 1)
          }}
        />
      )
  }
}
