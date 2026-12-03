import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, DatePicker, Input, Modal, Select, Space, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { InvoiceDetailModal } from '@renderer/components/invoices/InvoiceDetailModal'
import { InvoiceFormModal } from '@renderer/components/invoices/InvoiceFormModal'
import type { InvoiceFormTarget } from '@renderer/components/invoices/invoice-form-model'
import { loadInvoiceDetail } from '@renderer/components/invoices/invoice-detail-model'
import { openPreview } from '@renderer/components/print/print-actions'
import { TableSurface } from '@renderer/components/TableSurface'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { AppList } from '@renderer/components/list/AppList'
import type { RowAction } from '@renderer/components/list/list-model'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { useNewRecordShortcut } from '@renderer/components/shortcuts/useNewRecordShortcut'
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
  rowActions as invoiceRowActions,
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
    const outcome = await loadInvoiceDetail(window.api.invoice, invoice.id)
    if (outcome.ok) setDetail(outcome.invoice)
    else setActionError(outcome.message)
  }, [])

  // A4 fatura önizlemesi ayrı pencerede açılır; yazdırma ve PDF oradaki menüden yapılır.
  const printInvoice = useCallback(async (invoice: InvoiceListItem): Promise<void> => {
    setActionError(null)
    const result = await openPreview(window.api.print, { document: 'invoice', id: invoice.id })
    if (!result.ok) setActionError(result.message)
  }, [])

  const openDraft = useCallback(async (invoice: InvoiceListItem): Promise<void> => {
    setActionError(null)
    const outcome = await loadInvoiceDetail(window.api.invoice, invoice.id)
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

  useNewRecordShortcut(() => {
    setFormTarget({ mode: 'create' })
  })

  const columns: ColumnsType<InvoiceListItem> = [
    {
      title: 'Fatura no',
      dataIndex: 'invoiceNumber',
      width: 132,
      render: (_: unknown, record) => invoiceNumberText(record)
    },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 112,
      render: (_: unknown, record: InvoiceListItem) => (
        <Tag color={typeTagOf(record).color}>{typeTagOf(record).text}</Tag>
      )
    },
    { title: 'Cari', dataIndex: 'accountPartyName', ellipsis: true },
    {
      title: 'Fatura tarihi',
      dataIndex: 'issueDate',
      width: LIST_COLUMN_WIDTH.date,
      render: (v: string) => formatIsoDate(v)
    },
    {
      title: 'Ara toplam',
      dataIndex: 'subtotal',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      // Genel toplamdan türetilir; yalnızca geniş ekranda (≥1600 px) ayrı sütun olur.
      responsive: ['xxl'],
      render: (v: number) => formatTL(v)
    },
    {
      title: 'KDV toplamı',
      dataIndex: 'vatTotal',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      responsive: ['xxl'],
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Genel toplam',
      dataIndex: 'grandTotal',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: <span title={REMAINING_HINT}>Kalan bakiye</span>,
      key: 'remaining',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (_: unknown, record) => remainingText(record)
    },
    {
      title: 'Durum',
      dataIndex: 'status',
      width: LIST_COLUMN_WIDTH.status + 8,
      render: (status: InvoiceListItem['status']) => (
        <Tag color={STATUS_TAG[status].color}>{STATUS_TAG[status].text}</Tag>
      )
    }
  ]

  // Satıra tıklayınca ayrıntı (taslakta düzenleme formu) açılır; diğer işlemler sağdaki "⋯" menüsündedir.
  const openRow = (invoice: InvoiceListItem): void => {
    if (invoiceRowActions(invoice).includes('detail')) void openDetail(invoice)
    else void openDraft(invoice)
  }

  const menuActions = (invoice: InvoiceListItem): RowAction<InvoiceListItem>[] => {
    const allowed = invoiceRowActions(invoice)
    const items: RowAction<InvoiceListItem>[] = []
    if (allowed.includes('edit')) {
      items.push({
        key: 'edit',
        label: 'Düzenle',
        onSelect: (row) => {
          void openDraft(row)
        }
      })
    }
    if (allowed.includes('print')) {
      items.push({
        key: 'print',
        label: 'Yazdır',
        onSelect: (row) => {
          void printInvoice(row)
        }
      })
    }
    if (allowed.includes('cancel')) {
      items.push({
        key: 'cancel',
        label: 'İptal et',
        danger: true,
        onSelect: (row) => {
          confirmCancel(row)
        }
      })
    }
    return items
  }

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
        style={{ flex: '1 1 200px', maxWidth: 300, minWidth: 160 }}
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
      <div style={{ flex: '1 1 0' }} />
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

  const body = (
    <AppList<InvoiceListItem>
      state={state}
      columns={columns}
      rowKey="id"
      onOpen={openRow}
      actions={menuActions}
      rowLabel={(invoice) => invoiceNumberText(invoice)}
      selectedKey={detail?.id ?? null}
      pagination={{
        page: filters.page,
        pageSize: filters.pageSize,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onChange: (page, pageSize) => {
          setFilters((c) => ({ ...c, page, pageSize }))
        }
      }}
      labels={{
        loading: 'Faturalar yükleniyor',
        emptyTitle: 'Henüz fatura kaydı bulunmuyor',
        emptyHint: 'Satış ve alış faturaları kesilince burada listelenir',
        emptyFilteredTitle: 'Aramaya uyan fatura bulunamadı',
        emptyFilteredHint: 'Arama metnini veya süzgeçleri değiştirin',
        totalNoun: 'fatura',
        errorHint: 'Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın.'
      }}
      onRetry={reload}
      onClearFilters={() => {
        setSearchText('')
        setRangeKey((n) => n + 1)
        setFilters(INITIAL_FILTERS)
      }}
    />
  )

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
