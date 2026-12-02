import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import {
  Button,
  DatePicker,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { InvoiceDetailModal } from '@renderer/components/invoices/InvoiceDetailModal'
import { InvoiceFormModal } from '@renderer/components/invoices/InvoiceFormModal'
import type { InvoiceFormTarget } from '@renderer/components/invoices/invoice-form-model'
import { loadInvoiceDetail } from '@renderer/components/invoices/invoice-detail-model'
import { openPreview } from '@renderer/components/print/print-actions'
import { TableSurface } from '@renderer/components/TableSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import type { InvoiceDetail, InvoiceListItem } from '@shared/schemas/invoice'
import { formatTL } from '@shared/utils/currency'
import {
  INITIAL_FILTERS,
  type InvoiceListFilters,
  type ListState,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  STATUS_TAG,
  TYPE_FILTER_OPTIONS,
  typeTagOf,
  REMAINING_HINT,
  cancelInvoice,
  displayDateToIso,
  formatIsoDate,
  invoiceNumberText,
  loadInvoices,
  remainingText,
  rowActions,
  withFilterChange
} from './invoices/invoices-list-model'

const SEARCH_DEBOUNCE_MS = 300
const DATE_FORMAT = 'DD.MM.YYYY'

/** Fatura listesi (tablo stili): arama, tür, durum ve tarih süzgeci, sunucu tarafı sayfalama, iptal. */
export function InvoicesPage(): React.JSX.Element {
  const [filters, setFilters] = useState<InvoiceListFilters>(INITIAL_FILTERS)
  const [searchText, setSearchText] = useState('')
  // Tarih seçici kontrolsüz çalışır; süzgeçler temizlenince anahtar değişip seçiciyi sıfırlar.
  const [rangeKey, setRangeKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: ListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formTarget, setFormTarget] = useState<InvoiceFormTarget | null>(null)
  const [detail, setDetail] = useState<InvoiceDetail | null>(null)
  const [detailLoadingId, setDetailLoadingId] = useState<number | null>(null)
  const [printLoadingId, setPrintLoadingId] = useState<number | null>(null)
  const [messageApi, messageHolder] = message.useMessage()
  const [modal, modalHolder] = Modal.useModal()

  // Arama kutusu yazıldıkça her tuşta değil, kısa bir beklemeden sonra süzgece işlenir.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) =>
        current.search === searchText ? current : withFilterChange(current, { search: searchText })
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [searchText])

  // Yükleniyor durumu türetilir: yanıtın anahtarı güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
  const requestKey = JSON.stringify([filters, reloadKey])
  const state: ListState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadInvoices(window.api.invoice, filters).then((next) => {
      // Daha yeni bir istek başladıysa eski yanıt yok sayılır.
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [filters, requestKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  const openDetail = useCallback(async (invoice: InvoiceListItem): Promise<void> => {
    setActionError(null)
    setDetailLoadingId(invoice.id)
    const outcome = await loadInvoiceDetail(window.api.invoice, invoice.id)
    setDetailLoadingId(null)
    if (outcome.ok) setDetail(outcome.invoice)
    else setActionError(outcome.message)
  }, [])

  // A4 fatura önizlemesi ayrı pencerede açılır; yazdırma ve PDF oradaki menüden yapılır.
  const printInvoice = useCallback(async (invoice: InvoiceListItem): Promise<void> => {
    setActionError(null)
    setPrintLoadingId(invoice.id)
    const result = await openPreview(window.api.print, { document: 'invoice', id: invoice.id })
    setPrintLoadingId(null)
    if (!result.ok) setActionError(result.message)
  }, [])

  const openDraft = useCallback(async (invoice: InvoiceListItem): Promise<void> => {
    setActionError(null)
    setDetailLoadingId(invoice.id)
    const outcome = await loadInvoiceDetail(window.api.invoice, invoice.id)
    setDetailLoadingId(null)
    if (outcome.ok) setFormTarget({ mode: 'edit', invoice: outcome.invoice })
    else setActionError(outcome.message)
  }, [])

  const confirmCancel = useCallback(
    (invoice: InvoiceListItem): void => {
      modal.confirm({
        title: `${invoiceNumberText(invoice)} numaralı fatura iptal edilsin mi?`,
        content:
          'Stok ve cari bakiye etkisi geri alınır. Kayıt silinmez, iptal olarak kalır ve numarası yeniden kullanılmaz.',
        okText: 'Faturayı iptal et',
        cancelText: 'Vazgeç',
        okButtonProps: { danger: true },
        onOk: async () => {
          setActionError(null)
          const outcome = await cancelInvoice(window.api.invoice, invoice)
          if (outcome.ok) {
            void messageApi.success(outcome.notice)
            reload()
          } else {
            setActionError(outcome.message)
          }
        }
      })
    },
    [modal, messageApi, reload]
  )

  const columns: ColumnsType<InvoiceListItem> = [
    {
      title: 'Fatura no',
      dataIndex: 'invoiceNumber',
      width: 140,
      render: (_: unknown, record) => invoiceNumberText(record)
    },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 110,
      render: (_: unknown, record: InvoiceListItem) => (
        <Tag color={typeTagOf(record).color}>{typeTagOf(record).text}</Tag>
      )
    },
    { title: 'Cari', dataIndex: 'accountPartyName', width: TEXT_COLUMN_WIDTH, ellipsis: true },
    {
      title: 'Fatura tarihi',
      dataIndex: 'issueDate',
      width: 110,
      render: (v: string) => formatIsoDate(v)
    },
    {
      title: 'Ara toplam',
      dataIndex: 'subtotal',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'KDV toplamı',
      dataIndex: 'vatTotal',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Genel toplam',
      dataIndex: 'grandTotal',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: <span title={REMAINING_HINT}>Kalan bakiye</span>,
      key: 'remaining',
      ...MONEY_COLUMN,
      render: (_: unknown, record) => remainingText(record)
    },
    {
      title: 'Durum',
      dataIndex: 'status',
      width: 100,
      render: (status: InvoiceListItem['status']) => (
        <Tag color={STATUS_TAG[status].color}>{STATUS_TAG[status].text}</Tag>
      )
    },
    {
      title: 'İşlemler',
      key: 'actions',
      width: 260,
      render: (_: unknown, record) => {
        const actions = rowActions(record)
        return (
          <Space size="small">
            {actions.includes('detail') ? (
              <Button
                size="small"
                type="link"
                loading={detailLoadingId === record.id}
                onClick={() => {
                  void openDetail(record)
                }}
              >
                Detay
              </Button>
            ) : null}
            {actions.includes('edit') ? (
              <Button
                size="small"
                type="link"
                loading={detailLoadingId === record.id}
                onClick={() => {
                  void openDraft(record)
                }}
              >
                Düzenle
              </Button>
            ) : null}
            {actions.includes('print') ? (
              <Button
                size="small"
                type="link"
                loading={printLoadingId === record.id}
                onClick={() => {
                  void printInvoice(record)
                }}
              >
                Yazdır
              </Button>
            ) : null}
            {actions.includes('cancel') ? (
              <Button
                size="small"
                type="link"
                danger
                onClick={() => {
                  confirmCancel(record)
                }}
              >
                İptal et
              </Button>
            ) : null}
          </Space>
        )
      }
    }
  ]

  const toolbar = (
    <div className="mht-list-toolbar">
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Fatura no veya cari adı ile ara"
        aria-label="Fatura ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ width: 280 }}
      />
      <Select
        aria-label="Fatura türü"
        value={filters.type}
        options={TYPE_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(type) => {
          setFilters((c) => withFilterChange(c, { type }))
        }}
        style={{ width: 150 }}
      />
      <Select
        aria-label="Durum"
        value={filters.status}
        options={STATUS_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(status) => {
          setFilters((c) => withFilterChange(c, { status }))
        }}
        style={{ width: 130 }}
      />
      <DatePicker.RangePicker
        key={rangeKey}
        format={DATE_FORMAT}
        placeholder={['Başlangıç tarihi', 'Bitiş tarihi']}
        aria-label="Tarih aralığı"
        allowEmpty={[true, true]}
        onChange={(_dates, [from, to]) => {
          setFilters((c) =>
            withFilterChange(c, {
              dateFrom: displayDateToIso(from),
              dateTo: displayDateToIso(to)
            })
          )
        }}
      />
      <div style={{ flex: 1 }} />
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => {
          setFormTarget({ mode: 'create' })
        }}
      >
        Yeni fatura
      </Button>
    </div>
  )

  let body: React.JSX.Element
  switch (state.status) {
    case 'loading':
      body = <LoadingState message="Faturalar yükleniyor" />
      break
    case 'error':
      body = (
        <div style={{ padding: 12 }}>
          <ErrorState
            message={state.message}
            hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
            onRetry={reload}
          />
        </div>
      )
      break
    case 'empty':
      body = state.hasFilters ? (
        <EmptyState
          title="Aramaya uyan fatura bulunamadı"
          description="Arama metnini veya süzgeçleri değiştirin"
          action={
            <Button
              onClick={() => {
                setSearchText('')
                setRangeKey((n) => n + 1)
                setFilters(INITIAL_FILTERS)
              }}
            >
              Süzgeçleri temizle
            </Button>
          }
        />
      ) : (
        <EmptyState
          title="Henüz fatura kaydı bulunmuyor"
          description="Satış ve alış faturaları kesilince burada listelenir"
        />
      )
      break
    case 'ready':
      body = (
        <Table<InvoiceListItem>
          size="small"
          rowKey="id"
          scroll={tableScroll(columns)}
          columns={columns}
          dataSource={state.items}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: state.total,
            showSizeChanger: true,
            pageSizeOptions: [...PAGE_SIZE_OPTIONS],
            showTotal: (total) => `Toplam ${String(total)} fatura`
          }}
          onChange={(pagination) => {
            setFilters((c) => ({
              ...c,
              page: pagination.current ?? 1,
              pageSize: pagination.pageSize ?? c.pageSize
            }))
          }}
        />
      )
      break
  }

  return (
    <TableSurface>
      {messageHolder}
      {modalHolder}
      <InvoiceFormModal
        target={formTarget}
        onClose={() => {
          setFormTarget(null)
        }}
        onSaved={(_invoice, notice) => {
          setFormTarget(null)
          void messageApi.success(notice)
          reload()
        }}
      />
      <InvoiceDetailModal
        invoice={detail}
        onClose={() => {
          setDetail(null)
        }}
        onChanged={reload}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Faturalar
        </Typography.Title>
        <AppTableCard>
          {toolbar}
          {actionError ? (
            <div style={{ padding: '0 12px 12px' }}>
              <ErrorState message={actionError} />
            </div>
          ) : null}
          {body}
        </AppTableCard>
      </Space>
    </TableSurface>
  )
}
