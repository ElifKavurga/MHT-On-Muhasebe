import { Button, Descriptions, Table, Tag, Typography, message } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { PrintButton } from '@renderer/components/print/PrintButton'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import { STATUS_TAG, typeTagOf, formatIsoDate } from '@renderer/pages/invoices/invoices-list-model'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import type { InvoicePaymentRecord } from '@shared/schemas/invoice-payment'
import { formatTL } from '@shared/utils/currency'
import { InvoiceReturnModal } from './InvoiceReturnModal'
import { canReturn } from './invoice-return-model'
import { InvoicePaymentFormModal } from './InvoicePaymentFormModal'
import {
  type PaymentsState,
  actionLabel,
  canTakePayment,
  loadPayments,
  paidTotal,
  paymentStatus
} from './invoice-payment-model'
import {
  detailTitle,
  discountBreakdown,
  loadInvoiceDetail,
  orDash,
  vatBreakdown,
  type VatBreakdownRow
} from './invoice-detail-model'

interface InvoiceDetailModalProps {
  /** `null` ise pencere kapalıdır. */
  invoice: InvoiceDetail | null
  onClose: () => void
  /** Tahsilat veya ödeme kaydedilince çağrılır; liste sayfası kalan tutarları yeniler. */
  onChanged?: () => void
}

type Item = InvoiceDetail['items'][number]

const ITEM_COLUMNS: ColumnsType<Item> = [
  { title: 'Ürün', dataIndex: 'productName', width: 160, ellipsis: true },
  { title: 'Miktar', dataIndex: 'quantity', ...MONEY_COLUMN, width: 80 },
  {
    title: 'Birim fiyat',
    dataIndex: 'unitPrice',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  {
    title: 'İskonto',
    dataIndex: 'discountAmount',
    ...MONEY_COLUMN,
    width: 140,
    render: (v: number) => (v === 0 ? '—' : formatTL(v))
  },
  {
    title: 'KDV',
    dataIndex: 'vatRate',
    ...MONEY_COLUMN,
    width: 70,
    render: (v: number) => `%${String(v)}`
  },
  {
    title: 'KDV tutarı',
    dataIndex: 'vatAmount',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  {
    title: 'Satır toplamı',
    dataIndex: 'lineTotal',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  }
]

const VAT_COLUMNS: ColumnsType<VatBreakdownRow> = [
  { title: 'KDV oranı', dataIndex: 'rate', width: 100, render: (v: number) => `%${String(v)}` },
  {
    title: 'Matrah',
    dataIndex: 'base',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  { title: 'KDV', dataIndex: 'vat', ...MONEY_COLUMN, render: (v: number) => formatTL(v) }
]

const PAYMENT_COLUMNS: ColumnsType<InvoicePaymentRecord> = [
  { title: 'Tarih', dataIndex: 'date', width: 110, render: (v: string) => formatIsoDate(v) },
  { title: 'Kasa/banka hesabı', dataIndex: 'cashAccountName', width: 200, ellipsis: true },
  {
    title: 'Tutar',
    dataIndex: 'amount',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  {
    title: 'Açıklama',
    dataIndex: 'description',
    width: 200,
    ellipsis: true,
    render: (v: string | null) => orDash(v)
  }
]

/** Fatura ayrıntısı: başlık, cari, tarihler, durum, kalemler, toplamlar ve (onaylıda) ödemeler. */
export function InvoiceDetailModal({
  invoice,
  onClose,
  onChanged
}: InvoiceDetailModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={invoice !== null}
      title={invoice ? detailTitle(invoice) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={1000}
    >
      {invoice ? <DetailBody key={invoice.id} initial={invoice} onChanged={onChanged} /> : null}
    </ExpandableModal>
  )
}

interface BodyProps {
  initial: InvoiceDetail
  onChanged: (() => void) | undefined
}

function DetailBody({ initial, onChanged }: BodyProps): React.JSX.Element {
  const [invoice, setInvoice] = useState<InvoiceDetail>(initial)
  const [payments, setPayments] = useState<PaymentsState>({ status: 'loading' })
  const [paymentsKey, setPaymentsKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()
  const isIssued = invoice.status === 'ISSUED'

  useEffect(() => {
    if (!isIssued) return
    let cancelled = false
    void loadPayments(window.api.invoicePayment, initial.id).then((next) => {
      if (!cancelled) setPayments(next)
    })
    return () => {
      cancelled = true
    }
  }, [initial.id, isIssued, paymentsKey])

  const onSaved = useCallback(
    (notice: string): void => {
      setFormOpen(false)
      void messageApi.success(notice)
      setPayments({ status: 'loading' })
      setPaymentsKey((n) => n + 1)
      onChanged?.()
      void loadInvoiceDetail(window.api.invoice, initial.id).then((outcome) => {
        if (outcome.ok) setInvoice(outcome.invoice)
        else void messageApi.error(outcome.message)
      })
    },
    [initial.id, messageApi, onChanged]
  )

  const status = paymentStatus(invoice)
  // Kalan tutardan türetilen tutar iadeleri de içerir; tahsilat/ödeme yalnızca iade dışı kısımdır.
  const paidWithReturns = paidTotal(invoice)
  const paid =
    paidWithReturns === null ? null : Math.max(paidWithReturns - invoice.returnedAmount, 0)
  const linkedTotal =
    payments.status === 'ready' ? payments.items.reduce((sum, p) => sum + p.amount, 0) : 0
  const paidLabel = invoice.type === 'SALES' ? 'Tahsil edilen' : 'Ödenen'
  const discount = discountBreakdown(invoice)

  return (
    <>
      {messageHolder}
      {/* A4 çıktı: Yazdır menüsü, Ctrl+P ve Ctrl+Shift+P (S7-A1.4). */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 12 }}>
        {canReturn(invoice) ? (
          <Button
            onClick={() => {
              setReturnOpen(true)
            }}
          >
            İade faturası kes
          </Button>
        ) : null}
        <PrintButton document={{ document: 'invoice', id: initial.id }} />
      </div>
      <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }}>
        <Descriptions.Item label="Fatura türü">
          <Tag color={typeTagOf(invoice).color}>{typeTagOf(invoice).text}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Durum">
          <Tag color={STATUS_TAG[invoice.status].color}>{STATUS_TAG[invoice.status].text}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label="Cari">{invoice.accountPartyName}</Descriptions.Item>
        <Descriptions.Item label="Fatura numarası">
          {orDash(invoice.invoiceNumber)}
        </Descriptions.Item>
        <Descriptions.Item label="Fatura tarihi">
          {formatIsoDate(invoice.issueDate)}
        </Descriptions.Item>
        <Descriptions.Item label="Vade tarihi">
          {invoice.dueDate ? formatIsoDate(invoice.dueDate) : '—'}
        </Descriptions.Item>
        {invoice.isReturn ? (
          <Descriptions.Item label="Kaynak fatura" span={2}>
            {orDash(invoice.sourceInvoiceNumber)}
          </Descriptions.Item>
        ) : null}
        <Descriptions.Item label="Açıklama" span={2}>
          {orDash(invoice.description)}
        </Descriptions.Item>
      </Descriptions>

      <Table<Item>
        size="small"
        rowKey="id"
        pagination={false}
        scroll={tableScroll(ITEM_COLUMNS)}
        columns={ITEM_COLUMNS}
        dataSource={invoice.items}
      />

      <div className="mht-invoice-summary">
        <Table<VatBreakdownRow>
          size="small"
          rowKey="rate"
          pagination={false}
          scroll={tableScroll(VAT_COLUMNS)}
          columns={VAT_COLUMNS}
          dataSource={vatBreakdown(invoice.items)}
        />
        <dl aria-label="Fatura toplamları">
          <div>
            <dt>Tutar (iskontosuz)</dt>
            <dd className="mht-money">{formatTL(discount.gross)}</dd>
          </div>
          <div>
            <dt>Kalem iskontoları</dt>
            <dd className="mht-money">{formatTL(discount.itemDiscount)}</dd>
          </div>
          <div>
            <dt>Genel iskonto</dt>
            <dd className="mht-money">{formatTL(discount.generalDiscount)}</dd>
          </div>
          <div>
            <dt>Toplam iskonto</dt>
            <dd className="mht-money">{formatTL(discount.total)}</dd>
          </div>
          <div>
            <dt>Ara toplam</dt>
            <dd className="mht-money">{formatTL(invoice.subtotal)}</dd>
          </div>
          <div>
            <dt>KDV toplamı</dt>
            <dd className="mht-money">{formatTL(invoice.vatTotal)}</dd>
          </div>
          <div>
            <dt>
              <strong>Genel toplam</strong>
            </dt>
            <dd className="mht-money">
              <strong>{formatTL(invoice.grandTotal)}</strong>
            </dd>
          </div>
        </dl>
      </div>

      {isIssued && status && paid !== null && invoice.remainingAmount !== null ? (
        <section aria-label="Tahsilat ve ödeme" style={{ marginTop: 16 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8
            }}
          >
            <Typography.Title level={5} style={{ margin: 0 }}>
              {invoice.type === 'SALES' ? 'Tahsilat durumu' : 'Ödeme durumu'}
            </Typography.Title>
            {canTakePayment(invoice) ? (
              <Button
                type="primary"
                onClick={() => {
                  setFormOpen(true)
                }}
              >
                {actionLabel(invoice.type)}
              </Button>
            ) : null}
          </div>
          <Descriptions size="small" column={2} bordered style={{ marginBottom: 12 }}>
            <Descriptions.Item label="Genel toplam">
              <span className="mht-money">{formatTL(invoice.grandTotal)}</span>
            </Descriptions.Item>
            <Descriptions.Item label="Durum">
              <Tag color={status.color}>{status.text}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label={`${paidLabel} toplam`}>
              <span className="mht-money">{formatTL(paid)}</span>
            </Descriptions.Item>
            {invoice.returnedAmount > 0 ? (
              <Descriptions.Item label="İade edilen (mahsup)">
                <span className="mht-money">{formatTL(invoice.returnedAmount)}</span>
              </Descriptions.Item>
            ) : null}
            <Descriptions.Item label="Kalan bakiye">
              <strong className="mht-money">{formatTL(invoice.remainingAmount)}</strong>
            </Descriptions.Item>
          </Descriptions>

          {payments.status === 'loading' ? (
            <LoadingState message="Ödemeler yükleniyor" />
          ) : payments.status === 'error' ? (
            <ErrorState
              message={payments.message}
              hint="Tekrar deneyin"
              onRetry={() => {
                setPayments({ status: 'loading' })
                setPaymentsKey((n) => n + 1)
              }}
            />
          ) : payments.status === 'empty' ? (
            <EmptyState
              title="Bu faturaya bağlı kayıt yok"
              description={
                paid > 0
                  ? 'Kalan bakiye, cariye yapılan genel tahsilat ve ödemelerden düşülmüştür'
                  : canTakePayment(invoice)
                    ? `${actionLabel(invoice.type)} düğmesiyle ilk kaydı girin`
                    : undefined
              }
            />
          ) : (
            <>
              <Table<InvoicePaymentRecord>
                size="small"
                rowKey="id"
                pagination={false}
                scroll={tableScroll(PAYMENT_COLUMNS)}
                columns={PAYMENT_COLUMNS}
                dataSource={payments.items}
              />
              {paid > linkedTotal ? (
                <Typography.Text type="secondary">
                  Kalan bakiye, cariye yapılan genel tahsilat ve ödemelerden de düşülmüştür.
                </Typography.Text>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <InvoicePaymentFormModal
        invoice={formOpen ? invoice : null}
        onClose={() => {
          setFormOpen(false)
        }}
        onSaved={onSaved}
      />
      <InvoiceReturnModal
        source={returnOpen ? invoice : null}
        onClose={() => {
          setReturnOpen(false)
        }}
        onCreated={(created) => {
          setReturnOpen(false)
          void messageApi.success(`İade faturası kesildi: ${created.invoiceNumber ?? ''}`)
          onChanged?.()
          void loadInvoiceDetail(window.api.invoice, initial.id).then((outcome) => {
            if (outcome.ok) setInvoice(outcome.invoice)
          })
          setPayments({ status: 'loading' })
          setPaymentsKey((n) => n + 1)
        }}
      />
    </>
  )
}
