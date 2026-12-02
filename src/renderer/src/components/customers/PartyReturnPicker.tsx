import { Alert, Table } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN } from '@renderer/utils/table'
import type { InvoiceListItem } from '@shared/schemas/invoice'
import { INVOICE_TYPE_LABELS } from '@shared/types/invoice'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { returnableInvoices } from './party-return-model'

interface PartyReturnPickerProps {
  /** İade kesilecek cari; `null` ise pencere kapalıdır. */
  party: AccountPartyRecord | null
  onClose: () => void
  /** İade kesilecek kaynak faturanın numarası seçildi. */
  onPick: (invoiceId: number) => void
}

const COLUMNS: ColumnsType<InvoiceListItem> = [
  {
    title: 'Fatura no',
    dataIndex: 'invoiceNumber',
    width: 150,
    render: (v: string | null) => v ?? '—'
  },
  {
    title: 'Tür',
    dataIndex: 'type',
    width: 80,
    render: (t: InvoiceListItem['type']) => INVOICE_TYPE_LABELS[t]
  },
  { title: 'Tarih', dataIndex: 'issueDate', width: 110, render: (v: string) => formatDate(v) },
  {
    title: 'Genel toplam',
    dataIndex: 'grandTotal',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  {
    title: 'İade edilen',
    dataIndex: 'returnedAmount',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  }
]

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: InvoiceListItem[] }

/**
 * Cariden iade faturası: önce iadeye konu onaylı fatura seçilir (iade bir kaynak faturadan kesilir),
 * ardından her zamanki iade penceresi açılır.
 */
export function PartyReturnPicker({
  party,
  onClose,
  onPick
}: PartyReturnPickerProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={party !== null}
      title={party ? `İade faturası: ${party.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={720}
    >
      {party ? <Body partyId={party.id} onPick={onPick} /> : null}
    </ExpandableModal>
  )
}

function Body({
  partyId,
  onPick
}: {
  partyId: number
  onPick: (invoiceId: number) => void
}): React.JSX.Element {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    void window.api.invoice
      .list({ accountPartyId: partyId, status: 'ISSUED', page: 1, pageSize: 100 })
      .then((result) => {
        if (cancelled) return
        setState(
          result.ok
            ? { status: 'ready', items: returnableInvoices(result.data.items) }
            : { status: 'error', message: result.message }
        )
      })
      .catch(() => {
        if (!cancelled) {
          setState({ status: 'error', message: 'Faturalar yüklenemedi. Tekrar deneyin.' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [partyId])

  if (state.status === 'loading') return <LoadingState message="Faturalar yükleniyor" />
  if (state.status === 'error') return <Alert type="error" showIcon title={state.message} />
  if (state.items.length === 0) {
    return (
      <EmptyState
        title="İade edilebilecek fatura yok"
        description="İade, onaylı ve henüz tamamı iade edilmemiş bir faturadan kesilir"
      />
    )
  }
  return (
    <>
      <p style={{ margin: '0 0 8px' }}>İade edilecek faturayı seçin.</p>
      <Table<InvoiceListItem>
        size="small"
        rowKey="id"
        tableLayout="fixed"
        pagination={false}
        columns={COLUMNS}
        dataSource={state.items}
        rowClassName="mht-row--clickable"
        onRow={(row) => ({
          tabIndex: 0,
          onClick: () => {
            onPick(row.id)
          },
          onKeyDown: (e) => {
            if (e.key === 'Enter') onPick(row.id)
          }
        })}
      />
    </>
  )
}
