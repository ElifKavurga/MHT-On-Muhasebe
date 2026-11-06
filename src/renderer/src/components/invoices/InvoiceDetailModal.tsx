import { Descriptions, Modal, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { MONEY_COLUMN } from '@renderer/utils/table'
import { STATUS_TAG, TYPE_TAG, formatIsoDate } from '@renderer/pages/invoices/invoices-list-model'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { formatTL } from '@shared/utils/currency'
import {
  detailTitle,
  discountBreakdown,
  orDash,
  vatBreakdown,
  type VatBreakdownRow
} from './invoice-detail-model'

interface InvoiceDetailModalProps {
  /** `null` ise pencere kapalıdır. */
  invoice: InvoiceDetail | null
  onClose: () => void
}

type Item = InvoiceDetail['items'][number]

const ITEM_COLUMNS: ColumnsType<Item> = [
  { title: 'Ürün', dataIndex: 'productName', ellipsis: true },
  { title: 'Miktar', dataIndex: 'quantity', width: 80, ...MONEY_COLUMN },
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
    render: (v: number) => (v === 0 ? '—' : formatTL(v))
  },
  {
    title: 'KDV',
    dataIndex: 'vatRate',
    width: 70,
    ...MONEY_COLUMN,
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
  { title: 'KDV oranı', dataIndex: 'rate', render: (v: number) => `%${String(v)}` },
  {
    title: 'Matrah',
    dataIndex: 'base',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  { title: 'KDV', dataIndex: 'vat', ...MONEY_COLUMN, render: (v: number) => formatTL(v) }
]

/** Salt okunur fatura ayrıntısı: başlık, cari, tarihler, durum, kalemler ve toplamlar. */
export function InvoiceDetailModal({
  invoice,
  onClose
}: InvoiceDetailModalProps): React.JSX.Element {
  return (
    <Modal
      open={invoice !== null}
      title={invoice ? detailTitle(invoice) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={860}
    >
      {invoice ? (
        <>
          <Descriptions size="small" column={2} bordered style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Fatura türü">
              <Tag color={TYPE_TAG[invoice.type].color}>{TYPE_TAG[invoice.type].text}</Tag>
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
            <Descriptions.Item label="Açıklama" span={2}>
              {orDash(invoice.description)}
            </Descriptions.Item>
          </Descriptions>

          <Table<Item>
            size="small"
            rowKey="id"
            pagination={false}
            columns={ITEM_COLUMNS}
            dataSource={invoice.items}
          />

          <div className="mht-invoice-summary">
            <Table<VatBreakdownRow>
              size="small"
              rowKey="rate"
              pagination={false}
              columns={VAT_COLUMNS}
              dataSource={vatBreakdown(invoice.items)}
              style={{ flex: 1 }}
            />
            <dl aria-label="Fatura toplamları">
              <div>
                <dt>Tutar (iskontosuz)</dt>
                <dd className="mht-money">{formatTL(discountBreakdown(invoice).gross)}</dd>
              </div>
              <div>
                <dt>Kalem iskontoları</dt>
                <dd className="mht-money">{formatTL(discountBreakdown(invoice).itemDiscount)}</dd>
              </div>
              <div>
                <dt>Genel iskonto</dt>
                <dd className="mht-money">
                  {formatTL(discountBreakdown(invoice).generalDiscount)}
                </dd>
              </div>
              <div>
                <dt>Toplam iskonto</dt>
                <dd className="mht-money">{formatTL(discountBreakdown(invoice).total)}</dd>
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
        </>
      ) : null}
    </Modal>
  )
}
