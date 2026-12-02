import { Descriptions, Table, Tag } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { AccountMovementItem } from '@shared/schemas/account-movement'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { ACCOUNT_MOVEMENT_TYPE_LABELS } from '@shared/types/account-movement'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  STATEMENT_PAGE_SIZE,
  type StatementState,
  amountText,
  balanceText,
  loadStatement,
  statementInvoice
} from './statement-model'

interface CustomerStatementModalProps {
  /** `null` ise pencere kapalıdır. */
  party: AccountPartyRecord | null
  onClose: () => void
}

const COLUMNS: ColumnsType<AccountMovementItem> = [
  { title: 'Tarih', dataIndex: 'date', width: 100, render: (v: string) => formatDate(v) },
  {
    title: 'Hareket',
    dataIndex: 'movementType',
    width: 130,
    render: (type: AccountMovementItem['movementType']) => (
      <Tag>{ACCOUNT_MOVEMENT_TYPE_LABELS[type]}</Tag>
    )
  },
  {
    title: 'Fatura no',
    key: 'invoice',
    width: 130,
    render: (_: unknown, record) => statementInvoice(record)
  },
  {
    title: 'Borç',
    dataIndex: 'debitAmount',
    ...MONEY_COLUMN,
    render: (v: number) => amountText(v)
  },
  {
    title: 'Alacak',
    dataIndex: 'creditAmount',
    ...MONEY_COLUMN,
    render: (v: number) => amountText(v)
  },
  {
    title: 'Bakiye',
    dataIndex: 'runningBalance',
    ...MONEY_COLUMN,
    render: (v: number) => balanceText(v)
  }
]

/** Carinin borç/alacak hareketleri ve yürüyen bakiyesi (salt okunur). */
export function CustomerStatementModal({
  party,
  onClose
}: CustomerStatementModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={party !== null}
      title={party ? `Cari hareketleri: ${party.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={820}
    >
      {party ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <PrintButton document={{ document: 'account-statement', accountPartyId: party.id }} />
          </div>
          <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Borç bakiyesi">
              {formatTL(party.borcBakiye)}
            </Descriptions.Item>
            <Descriptions.Item label="Alacak bakiyesi">
              {formatTL(party.alacakBakiye)}
            </Descriptions.Item>
          </Descriptions>
          <StatementList partyId={party.id} />
        </>
      ) : null}
    </ExpandableModal>
  )
}

function StatementList({ partyId }: { partyId: number }): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: StatementState } | null>(null)

  // Yükleniyor durumu istek anahtarından türetilir; eski yanıt yok sayılır.
  const requestKey = JSON.stringify([partyId, page, reloadKey])
  const state: StatementState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadStatement(window.api.accountMovement, partyId, page).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [partyId, page, requestKey])

  switch (state.status) {
    case 'loading':
      return <LoadingState message="Cari hareketleri yükleniyor" />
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
          title="Bu cari için hareket yok"
          description="Fatura kesildikçe borç ve alacak hareketleri burada listelenir"
        />
      )
    case 'ready':
      return (
        <Table<AccountMovementItem>
          size="small"
          rowKey="id"
          scroll={tableScroll(COLUMNS)}
          columns={COLUMNS}
          dataSource={state.items}
          pagination={{
            current: page,
            pageSize: STATEMENT_PAGE_SIZE,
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
