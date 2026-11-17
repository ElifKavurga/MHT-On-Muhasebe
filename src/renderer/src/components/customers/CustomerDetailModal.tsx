import { Descriptions, Modal, Space, Table, Tabs, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { AccountMovementItem, OpenInvoice } from '@shared/schemas/account-movement'
import { ACCOUNT_MOVEMENT_TYPE_LABELS } from '@shared/types/account-movement'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import { INVOICE_TYPE_LABELS } from '@shared/types/invoice'
import { formatTL } from '@shared/utils/currency'
import { dateToDateOnly, formatDate } from '@shared/utils/date'
import { amountText, balanceText, statementInvoice } from './statement-model'
import {
  type DetailState,
  OVERDUE_BADGE,
  balanceTag,
  contactDetailText,
  creditLimitExceeded,
  creditLimitText,
  isOverdue,
  loadPartyDetail,
  openTotals,
  orDash,
  paymentBadge,
  taxText
} from './customer-detail-model'

interface CustomerDetailModalProps {
  /** `null` ise pencere kapalıdır. */
  party: AccountPartyRecord | null
  onClose: () => void
}

const MOVEMENT_COLUMNS: ColumnsType<AccountMovementItem> = [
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
    title: 'Yürüyen bakiye',
    dataIndex: 'runningBalance',
    ...MONEY_COLUMN,
    render: (v: number) => balanceText(v)
  }
]

function invoiceColumns(today: string): ColumnsType<OpenInvoice> {
  return [
    {
      title: 'Fatura no',
      dataIndex: 'invoiceNumber',
      width: 130,
      render: (v: string | null) => orDash(v)
    },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 80,
      render: (type: OpenInvoice['type']) => INVOICE_TYPE_LABELS[type]
    },
    { title: 'Tarih', dataIndex: 'issueDate', width: 100, render: (v: string) => formatDate(v) },
    {
      title: 'Vade',
      dataIndex: 'dueDate',
      width: 100,
      render: (v: string | null) => (v ? formatDate(v) : '—')
    },
    {
      title: 'Toplam tutar',
      dataIndex: 'grandTotal',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Kalan bakiye',
      dataIndex: 'remainingAmount',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Durum',
      key: 'status',
      width: 190,
      render: (_: unknown, record) => {
        const badge = paymentBadge(record)
        return (
          <Space size={4}>
            <Tag color={badge.color}>{badge.text}</Tag>
            {isOverdue(record, today) ? (
              <Tag color={OVERDUE_BADGE.color}>{OVERDUE_BADGE.text}</Tag>
            ) : null}
          </Space>
        )
      }
    }
  ]
}

/** Cari detayı: kart bilgisi, borç/alacak/net bakiye, açık faturalar ve son hareketler. */
export function CustomerDetailModal({
  party,
  onClose
}: CustomerDetailModalProps): React.JSX.Element {
  return (
    <Modal
      open={party !== null}
      title={party ? `Cari detayı: ${party.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={900}
    >
      {party ? <DetailBody key={party.id} partyId={party.id} /> : null}
    </Modal>
  )
}

function DetailBody({ partyId }: { partyId: number }): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ key: number; state: DetailState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const state: DetailState = loaded?.key === reloadKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadPartyDetail(window.api.accountParty, partyId).then((next) => {
      if (!cancelled) setLoaded({ key: reloadKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [partyId, reloadKey])

  if (state.status === 'loading') return <LoadingState message="Cari detayı yükleniyor" />
  if (state.status === 'error') {
    return (
      <ErrorState
        message={state.message}
        hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
        onRetry={() => {
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }

  const { party, summary, openInvoices, recentMovements } = state.detail
  const net = balanceTag(summary.netBalance)
  const totals = openTotals(openInvoices)
  const today = dateToDateOnly(new Date())
  const openInvoiceColumns = invoiceColumns(today)

  return (
    <>
      <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }}>
        <Descriptions.Item label="Cari unvanı">{party.name}</Descriptions.Item>
        <Descriptions.Item label="Tür">
          <Tag>{ACCOUNT_PARTY_TYPE_LABELS[party.type]}</Tag>
          {party.isActive ? null : <Tag>Pasif</Tag>}
        </Descriptions.Item>
        <Descriptions.Item label="Vergi no / vergi dairesi">{taxText(party)}</Descriptions.Item>
        <Descriptions.Item label="Telefon / e-posta">{contactDetailText(party)}</Descriptions.Item>
        <Descriptions.Item label="Adres" span={2}>
          {orDash(party.address)}
        </Descriptions.Item>
        <Descriptions.Item label="Kredi limiti">
          <span className="mht-money">{creditLimitText(party.creditLimit)}</span>{' '}
          {creditLimitExceeded(party.creditLimit, summary.netBalance) ? (
            <Tag color="error">Limit aşıldı</Tag>
          ) : null}
        </Descriptions.Item>
        <Descriptions.Item label="Vade günü">{String(party.paymentTermDays)}</Descriptions.Item>
        <Descriptions.Item label="Toplam borç">
          <span className="mht-money">{formatTL(summary.totalDebit)}</span>
        </Descriptions.Item>
        <Descriptions.Item label="Toplam alacak">
          <span className="mht-money">{formatTL(summary.totalCredit)}</span>
        </Descriptions.Item>
        <Descriptions.Item label="Net bakiye" span={2}>
          <Tag color={net.color}>{net.text}</Tag>
        </Descriptions.Item>
      </Descriptions>

      <Tabs
        items={[
          {
            key: 'open',
            label: `Açık faturalar (${String(openInvoices.length)})`,
            children:
              openInvoices.length === 0 ? (
                <EmptyState
                  title="Açık fatura bulunmuyor"
                  description="Ödenmemiş veya kısmi ödenmiş onaylı fatura yok"
                />
              ) : (
                <>
                  <Table<OpenInvoice>
                    size="small"
                    rowKey="id"
                    pagination={false}
                    scroll={tableScroll(openInvoiceColumns)}
                    columns={openInvoiceColumns}
                    dataSource={openInvoices}
                  />
                  {/* İki toplam dar pencerede alt alta geçer; tutarlar bölünmez. */}
                  <p
                    style={{
                      margin: '8px 0 0',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'flex-end',
                      columnGap: 8
                    }}
                  >
                    <span className="mht-money">Satış kalanı {formatTL(totals.sales)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="mht-money">Alış kalanı {formatTL(totals.purchase)}</span>
                  </p>
                </>
              )
          },
          {
            key: 'movements',
            label: 'Son hareketler',
            children:
              recentMovements.length === 0 ? (
                <EmptyState
                  title="Henüz cari hareketi bulunmuyor"
                  description="Fatura, tahsilat veya ödeme girildikçe burada listelenir"
                />
              ) : (
                <Table<AccountMovementItem>
                  size="small"
                  rowKey="id"
                  pagination={false}
                  scroll={tableScroll(MOVEMENT_COLUMNS)}
                  columns={MOVEMENT_COLUMNS}
                  dataSource={recentMovements}
                />
              )
          }
        ]}
      />
    </>
  )
}
