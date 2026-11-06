import { Descriptions, Modal, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  STATUS_TAG,
  TYPE_TAG,
  invoiceNumberText
} from '@renderer/pages/invoices/invoices-list-model'
import { MONEY_COLUMN } from '@renderer/utils/table'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  STATEMENT_PAGE_SIZE,
  type StatementState,
  loadStatement,
  statementAmounts
} from './statement-model'

interface CustomerStatementModalProps {
  /** `null` ise pencere kapalıdır. */
  party: AccountPartyRecord | null
  onClose: () => void
}

const money = (v: number): string => (v === 0 ? '—' : formatTL(v))

const COLUMNS: ColumnsType<InvoiceListItem> = [
  { title: 'Tarih', dataIndex: 'issueDate', width: 100, render: (v: string) => formatDate(v) },
  {
    title: 'Fatura no',
    dataIndex: 'invoiceNumber',
    width: 140,
    render: (_: unknown, record) => invoiceNumberText(record)
  },
  {
    title: 'Tür',
    dataIndex: 'type',
    width: 80,
    render: (type: InvoiceListItem['type']) => (
      <Tag color={TYPE_TAG[type].color}>{TYPE_TAG[type].text}</Tag>
    )
  },
  {
    title: 'Borç',
    key: 'debit',
    ...MONEY_COLUMN,
    render: (_: unknown, record) => money(statementAmounts(record).debit)
  },
  {
    title: 'Alacak',
    key: 'credit',
    ...MONEY_COLUMN,
    render: (_: unknown, record) => money(statementAmounts(record).credit)
  },
  {
    title: 'Durum',
    dataIndex: 'status',
    width: 100,
    render: (status: InvoiceListItem['status']) => (
      <Tag color={STATUS_TAG[status].color}>{STATUS_TAG[status].text}</Tag>
    )
  }
]

/** Carinin fatura kaynaklı borç/alacak hareketleri (salt okunur). Bakiyeler cari kartından gelir. */
export function CustomerStatementModal({
  party,
  onClose
}: CustomerStatementModalProps): React.JSX.Element {
  return (
    <Modal
      open={party !== null}
      title={party ? `Cari hareketleri: ${party.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={820}
    >
      {party ? (
        <>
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
    </Modal>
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
    void loadStatement(window.api.invoice, partyId, page).then((next) => {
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
        <Table<InvoiceListItem>
          size="small"
          rowKey="id"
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
