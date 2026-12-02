import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Button, Input, Select, Space, Tag, Typography, message } from 'antd'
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
import { AppChip } from '@renderer/components/common/AppChip'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { InitialsBadge } from '@renderer/components/common/InitialsBadge'
import { AppList } from '@renderer/components/list/AppList'
import type { RowAction } from '@renderer/components/list/list-model'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import {
  type CustomerListFilters,
  INITIAL_FILTERS,
  type ListState,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  TYPE_FILTER_OPTIONS,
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
    {
      title: 'Cari kodu',
      dataIndex: 'code',
      width: LIST_COLUMN_WIDTH.code,
      responsive: ['xl'],
      render: (v: string | null) => v ?? '—'
    },
    {
      title: 'Ad',
      dataIndex: 'name',
      ellipsis: true,
      render: (name: string) => (
        <span className="mht-name-cell">
          <InitialsBadge name={name} />
          <span title={name}>{name}</span>
        </span>
      )
    },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: LIST_COLUMN_WIDTH.tag,
      render: (type: AccountPartyRecord['type']) => (
        <AppChip tone={type === 'CUSTOMER' ? 'blue' : 'neutral'}>
          {ACCOUNT_PARTY_TYPE_LABELS[type]}
        </AppChip>
      )
    },
    {
      title: 'Telefon/e-posta',
      key: 'contact',
      width: 200,
      ellipsis: true,
      // Ayrıntı penceresinde de var; yalnızca geniş ekranda (≥1600 px) listede gösterilir.
      responsive: ['xxl'],
      render: (_: unknown, record) => contactText(record)
    },
    {
      title: 'Alacak bakiyesi',
      dataIndex: 'alacakBakiye',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Borç bakiyesi',
      dataIndex: 'borcBakiye',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Durum',
      dataIndex: 'isActive',
      width: LIST_COLUMN_WIDTH.status,
      render: (active: boolean) => (active ? <Tag color="success">Aktif</Tag> : <Tag>Pasif</Tag>)
    }
  ]

  // Satıra tıklayınca detay açılır; diğer işlemler sağdaki "⋯" menüsündedir.
  const rowActions = (record: AccountPartyRecord): RowAction<AccountPartyRecord>[] => {
    const items: RowAction<AccountPartyRecord>[] = [
      {
        key: 'edit',
        label: 'Düzenle',
        onSelect: (row) => {
          setFormTarget({ mode: 'edit', record: row })
        }
      },
      {
        key: 'statement',
        label: 'Cari hareketleri',
        onSelect: (row) => {
          setStatementOf(row)
        }
      }
    ]
    if (record.isActive) {
      items.push(
        {
          key: 'collection',
          label: 'Tahsilat al',
          onSelect: (row) => {
            setCashTarget({ kind: 'COLLECTION', party: row })
          }
        },
        {
          key: 'payment',
          label: 'Ödeme yap',
          onSelect: (row) => {
            setCashTarget({ kind: 'PAYMENT', party: row })
          }
        },
        {
          key: 'archive',
          label: 'Pasife al',
          confirm: {
            title: 'Cari pasife alınsın mı?',
            description: 'Kayıt silinmez; listede pasif olarak görünür.',
            okText: 'Pasife al'
          },
          onSelect: (row) => {
            void archive(row)
          }
        }
      )
    }
    return items
  }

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
        style={{ flex: '1 1 200px', maxWidth: 300, minWidth: 160 }}
      />
      <Select
        aria-label="Cari türü"
        value={filters.type}
        options={TYPE_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(type) => {
          setFilters((c) => withFilterChange(c, { type }))
        }}
        style={{ width: 176 }}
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
      <div style={{ flex: '1 1 0' }} />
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

  const body = (
    <AppList<AccountPartyRecord>
      state={state}
      columns={columns}
      rowKey="id"
      onOpen={setDetailOf}
      actions={rowActions}
      rowLabel={(record) => record.name}
      selectedKey={detailOf?.id ?? null}
      pagination={{
        page: filters.page,
        pageSize: filters.pageSize,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onChange: (page, pageSize) => {
          setFilters((c) => ({ ...c, page, pageSize }))
        }
      }}
      labels={{
        loading: 'Cariler yükleniyor',
        emptyTitle: 'Henüz cari kaydı bulunmuyor',
        emptyHint: 'Müşteri ve tedarikçileri cari olarak ekleyince burada listelenir',
        emptyFilteredTitle: 'Aramaya uyan cari bulunamadı',
        emptyFilteredHint: 'Arama metnini veya süzgeçleri değiştirin',
        totalNoun: 'cari',
        errorHint: 'Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın.'
      }}
      onRetry={reload}
      onClearFilters={() => {
        setSearchText('')
        setFilters(INITIAL_FILTERS)
      }}
    />
  )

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
