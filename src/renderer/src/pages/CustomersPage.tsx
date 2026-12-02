import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Input, Popconfirm, Select, Space, Table, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { CustomerFormModal } from '@renderer/components/customers/CustomerFormModal'
import type { CustomerFormMode } from '@renderer/components/customers/customer-form-model'
import {
  CollectionPaymentModal,
  type CollectionPaymentTarget
} from '@renderer/components/customers/CollectionPaymentModal'
import { CustomerDetailModal } from '@renderer/components/customers/CustomerDetailModal'
import { CustomerStatementModal } from '@renderer/components/customers/CustomerStatementModal'
import { TableSurface } from '@renderer/components/TableSurface'
import { ImportButton } from '@renderer/components/import/ImportButton'
import { ImportTemplateButton } from '@renderer/components/import/ImportTemplateButton'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { withoutPaging } from '@renderer/components/export/export-model'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import {
  type CustomerListFilters,
  INITIAL_FILTERS,
  type ListState,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  TYPE_FILTER_OPTIONS,
  TYPE_TAG_COLOR,
  contactText,
  loadCustomers,
  toListRequest,
  withFilterChange
} from './customers/customers-list-model'

const SEARCH_DEBOUNCE_MS = 300

/** Cariler sayfası (tablo stili): arama, tür ve durum süzgeci, sunucu tarafı sayfalama. */
export function CustomersPage(): React.JSX.Element {
  const [filters, setFilters] = useState<CustomerListFilters>(INITIAL_FILTERS)
  const [searchText, setSearchText] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; state: ListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formTarget, setFormTarget] = useState<CustomerFormMode | null>(null)
  const [detailOf, setDetailOf] = useState<AccountPartyRecord | null>(null)
  const [statementOf, setStatementOf] = useState<AccountPartyRecord | null>(null)
  const [cashTarget, setCashTarget] = useState<CollectionPaymentTarget | null>(null)
  const [messageApi, messageHolder] = message.useMessage()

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
    void loadCustomers(window.api.accountParty, filters).then((next) => {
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

  const archive = useCallback(
    async (record: AccountPartyRecord): Promise<void> => {
      setActionError(null)
      try {
        const result = await window.api.accountParty.archive({ id: record.id })
        if (result.ok) reload()
        else setActionError(result.message)
      } catch {
        setActionError('Cari pasife alınamadı. Tekrar deneyin.')
      }
    },
    [reload]
  )

  const columns: ColumnsType<AccountPartyRecord> = [
    { title: 'Cari kodu', dataIndex: 'code', width: 110, render: (v: string | null) => v ?? '—' },
    { title: 'Ad', dataIndex: 'name', width: TEXT_COLUMN_WIDTH, ellipsis: true },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 170,
      render: (type: AccountPartyRecord['type']) => (
        <Tag color={TYPE_TAG_COLOR[type]}>{ACCOUNT_PARTY_TYPE_LABELS[type]}</Tag>
      )
    },
    {
      title: 'Telefon/e-posta',
      key: 'contact',
      width: 180,
      ellipsis: true,
      render: (_: unknown, record) => contactText(record)
    },
    {
      title: 'Alacak bakiyesi',
      dataIndex: 'alacakBakiye',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Borç bakiyesi',
      dataIndex: 'borcBakiye',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Durum',
      dataIndex: 'isActive',
      width: 90,
      render: (active: boolean) => (active ? <Tag color="success">Aktif</Tag> : <Tag>Pasif</Tag>)
    },
    {
      title: 'İşlemler',
      key: 'actions',
      width: 440,
      render: (_: unknown, record) => (
        <Space size="small">
          <Button
            size="small"
            type="link"
            onClick={() => {
              setDetailOf(record)
            }}
          >
            Detay
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setFormTarget({ mode: 'edit', record })
            }}
          >
            Düzenle
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() => {
              setStatementOf(record)
            }}
          >
            Cari hareketleri
          </Button>
          {record.isActive ? (
            <>
              <Button
                size="small"
                type="link"
                onClick={() => {
                  setCashTarget({ kind: 'COLLECTION', party: record })
                }}
              >
                Tahsilat al
              </Button>
              <Button
                size="small"
                type="link"
                onClick={() => {
                  setCashTarget({ kind: 'PAYMENT', party: record })
                }}
              >
                Ödeme yap
              </Button>
            </>
          ) : null}
          {record.isActive ? (
            <Popconfirm
              title="Cari pasife alınsın mı?"
              description="Kayıt silinmez; listede pasif olarak görünür."
              okText="Pasife al"
              cancelText="Vazgeç"
              onConfirm={() => {
                void archive(record)
              }}
            >
              <Button size="small" type="link">
                Pasife al
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      )
    }
  ]

  const toolbar = (
    <div className="mht-list-toolbar">
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Ad, kod veya vergi no ile ara"
        aria-label="Cari ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ width: 280 }}
      />
      <Select
        aria-label="Cari türü"
        value={filters.type}
        options={TYPE_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(type) => {
          setFilters((c) => withFilterChange(c, { type }))
        }}
        style={{ width: 200 }}
      />
      <Select
        aria-label="Durum"
        value={filters.status}
        options={STATUS_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(status) => {
          setFilters((c) => withFilterChange(c, { status }))
        }}
        style={{ width: 120 }}
      />
      <div style={{ flex: 1 }} />
      <ImportButton kind="account-party" onImported={reload} />
      <ImportTemplateButton kind="account-party" />
      <ExportButton
        target={{ list: 'account-party', filters: withoutPaging(toListRequest(filters)) }}
      />
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => {
          setFormTarget({ mode: 'create' })
        }}
      >
        Yeni cari
      </Button>
    </div>
  )

  let body: React.JSX.Element
  switch (state.status) {
    case 'loading':
      body = <LoadingState message="Cariler yükleniyor" />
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
          title="Aramaya uyan cari bulunamadı"
          description="Arama metnini veya süzgeçleri değiştirin"
          action={
            <Button
              onClick={() => {
                setSearchText('')
                setFilters(INITIAL_FILTERS)
              }}
            >
              Süzgeçleri temizle
            </Button>
          }
        />
      ) : (
        <EmptyState
          title="Henüz cari kaydı bulunmuyor"
          description="Müşteri ve tedarikçileri cari olarak ekleyince burada listelenir"
        />
      )
      break
    case 'ready':
      body = (
        <Table<AccountPartyRecord>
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
            showTotal: (total) => `Toplam ${String(total)} cari`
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
      <CustomerDetailModal
        party={detailOf}
        onClose={() => {
          setDetailOf(null)
        }}
      />
      <CustomerStatementModal
        party={statementOf}
        onClose={() => {
          setStatementOf(null)
        }}
      />
      <CollectionPaymentModal
        target={cashTarget}
        onClose={() => {
          setCashTarget(null)
        }}
        onSaved={(notice) => {
          setCashTarget(null)
          void messageApi.success(notice)
          reload()
        }}
      />
      <CustomerFormModal
        target={formTarget}
        onClose={() => {
          setFormTarget(null)
        }}
        onSaved={(_record, notice) => {
          setFormTarget(null)
          void messageApi.success(notice)
          reload()
        }}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Cariler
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
