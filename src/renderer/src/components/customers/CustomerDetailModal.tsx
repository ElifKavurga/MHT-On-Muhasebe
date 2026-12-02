import { Alert, Button, Descriptions, Divider, Modal, Space, Table, Tag } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { InvoiceDetailModal } from '@renderer/components/invoices/InvoiceDetailModal'
import { loadInvoiceDetail } from '@renderer/components/invoices/invoice-detail-model'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { AccountMovementItem } from '@shared/schemas/account-movement'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { ACCOUNT_MOVEMENT_TYPE_LABELS } from '@shared/types/account-movement'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import { amountText, balanceText, statementInvoice } from './statement-model'
import {
  type DetailState,
  balanceTag,
  contactDetailText,
  creditLimitExceeded,
  creditLimitText,
  loadPartyDetail,
  orDash,
  taxText
} from './customer-detail-model'

/** Detay penceresinin üstündeki işlemler. Verilmeyen işlemin düğmesi gösterilmez (ör. ana sayfada). */
export interface CustomerDetailActions {
  onEdit?: (party: AccountPartyRecord) => void
  onCollect?: (party: AccountPartyRecord) => void
  onPay?: (party: AccountPartyRecord) => void
  /** Tüm cari hareketleri (ekstre) penceresi. */
  onStatement?: (party: AccountPartyRecord) => void
  onArchive?: (party: AccountPartyRecord) => void
  /** Cariye yeni satış faturası (müşteri ve hem müşteri hem tedarikçi olan carilerde). */
  onSalesInvoice?: (party: AccountPartyRecord) => void
  /** Cariye yeni alış faturası (tedarikçi ve hem müşteri hem tedarikçi olan carilerde). */
  onPurchaseInvoice?: (party: AccountPartyRecord) => void
  /** Carinin faturalarından birine iade faturası. */
  onReturnInvoice?: (party: AccountPartyRecord) => void
  /** Cariye çek/senet kaydı (alınan veya verilen). */
  onCheque?: (party: AccountPartyRecord) => void
  /** Pasif cariyi yeniden aktif eder. */
  onActivate?: (party: AccountPartyRecord) => void
}

interface CustomerDetailModalProps extends CustomerDetailActions {
  /** `null` ise pencere kapalıdır. */
  party: AccountPartyRecord | null
  onClose: () => void
  /** Değiştikçe detay yeniden yüklenir (tahsilat/ödeme/düzenleme sonrası). */
  refreshKey?: number
}

function movementColumns(
  onOpenInvoice: (invoiceId: number) => void
): ColumnsType<AccountMovementItem> {
  return [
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
      render: (_: unknown, record) =>
        record.invoiceId === null ? (
          statementInvoice(record)
        ) : (
          <Button
            type="link"
            size="small"
            style={{ padding: 0 }}
            aria-label={`${statementInvoice(record)} faturasını aç`}
            onClick={() => {
              if (record.invoiceId !== null) onOpenInvoice(record.invoiceId)
            }}
          >
            {statementInvoice(record)}
          </Button>
        )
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
}

/**
 * Cari detayı: kart bilgisi, borç/alacak/net bakiye ve son hareketler. Tahsilat, ödeme, düzenleme
 * ve pasife alma işlemleri üstteki düğmelerdedir; hareketteki fatura numarasına tıklayınca fatura
 * detayı açılır.
 */
export function CustomerDetailModal({
  party,
  onClose,
  refreshKey = 0,
  ...actions
}: CustomerDetailModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={party !== null}
      title={party ? `Cari detayı: ${party.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={900}
    >
      {party ? (
        <DetailBody key={party.id} partyId={party.id} refreshKey={refreshKey} {...actions} />
      ) : null}
    </ExpandableModal>
  )
}

function DetailBody({
  partyId,
  refreshKey,
  onEdit,
  onCollect,
  onPay,
  onStatement,
  onArchive,
  onSalesInvoice,
  onPurchaseInvoice,
  onReturnInvoice,
  onCheque,
  onActivate
}: { partyId: number; refreshKey: number } & CustomerDetailActions): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ key: string; state: DetailState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null)
  const [invoiceError, setInvoiceError] = useState<string | null>(null)
  const [modal, modalHolder] = Modal.useModal()
  const requestKey = `${String(refreshKey)}-${String(reloadKey)}`
  const state: DetailState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadPartyDetail(window.api.accountParty, partyId).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [partyId, requestKey])

  const openInvoice = async (invoiceId: number): Promise<void> => {
    setInvoiceError(null)
    const outcome = await loadInvoiceDetail(window.api.invoice, invoiceId)
    if (outcome.ok) setInvoice(outcome.invoice)
    else setInvoiceError(outcome.message)
  }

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

  const { party, summary, recentMovements } = state.detail
  const net = balanceTag(summary.netBalance)
  const columns = movementColumns((id) => {
    void openInvoice(id)
  })

  const confirmArchive = (): void => {
    modal.confirm({
      title: 'Cari pasife alınsın mı?',
      content: 'Kayıt silinmez; listede pasif olarak görünür.',
      okText: 'Pasife al',
      cancelText: 'Vazgeç',
      onOk: () => {
        onArchive?.(party)
      }
    })
  }

  return (
    <>
      {modalHolder}
      <Space wrap size={8} style={{ marginBottom: 12 }}>
        {party.isActive && onCollect ? (
          <Button
            type="primary"
            onClick={() => {
              onCollect(party)
            }}
          >
            Tahsilat al
          </Button>
        ) : null}
        {party.isActive && onPay ? (
          <Button
            onClick={() => {
              onPay(party)
            }}
          >
            Ödeme yap
          </Button>
        ) : null}
        {party.isActive && (onSalesInvoice ?? onPurchaseInvoice ?? onReturnInvoice ?? onCheque) ? (
          <Divider orientation="vertical" style={{ margin: 0, height: 24 }} />
        ) : null}
        {party.isActive && onSalesInvoice && party.type !== 'SUPPLIER' ? (
          <Button
            onClick={() => {
              onSalesInvoice(party)
            }}
          >
            Satış faturası
          </Button>
        ) : null}
        {party.isActive && onPurchaseInvoice && party.type !== 'CUSTOMER' ? (
          <Button
            onClick={() => {
              onPurchaseInvoice(party)
            }}
          >
            Alış faturası
          </Button>
        ) : null}
        {party.isActive && onReturnInvoice ? (
          <Button
            onClick={() => {
              onReturnInvoice(party)
            }}
          >
            İade faturası
          </Button>
        ) : null}
        {party.isActive && onCheque ? (
          <Button
            onClick={() => {
              onCheque(party)
            }}
          >
            Çek/senet
          </Button>
        ) : null}
        {onStatement || onEdit || onArchive || onActivate ? (
          <Divider orientation="vertical" style={{ margin: 0, height: 24 }} />
        ) : null}
        {onStatement ? (
          <Button
            onClick={() => {
              onStatement(party)
            }}
          >
            Tüm hareketler
          </Button>
        ) : null}
        {onEdit ? (
          <Button
            onClick={() => {
              onEdit(party)
            }}
          >
            Düzenle
          </Button>
        ) : null}
        {party.isActive && onArchive ? (
          <Button danger onClick={confirmArchive}>
            Pasife al
          </Button>
        ) : null}
        {!party.isActive && onActivate ? (
          <Button
            type="primary"
            onClick={() => {
              onActivate(party)
            }}
          >
            Yeniden aktif et
          </Button>
        ) : null}
      </Space>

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

      <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Son hareketler</h3>
      {invoiceError ? (
        <Alert type="error" showIcon title={invoiceError} style={{ marginBottom: 8 }} />
      ) : null}
      {recentMovements.length === 0 ? (
        <EmptyState
          title="Henüz cari hareketi bulunmuyor"
          description="Fatura, tahsilat veya ödeme girildikçe burada listelenir"
        />
      ) : (
        <Table<AccountMovementItem>
          size="small"
          rowKey="id"
          pagination={false}
          scroll={tableScroll(columns)}
          columns={columns}
          dataSource={recentMovements}
        />
      )}
      <InvoiceDetailModal
        invoice={invoice}
        onClose={() => {
          setInvoice(null)
        }}
        onChanged={() => {
          setReloadKey((n) => n + 1)
        }}
      />
    </>
  )
}
