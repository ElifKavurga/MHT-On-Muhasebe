import { PlusOutlined, SearchOutlined, WarningOutlined } from '@ant-design/icons'
import { Button, Input, Select, Space, Tag, Tooltip, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { BulkPriceModal } from '@renderer/components/products/BulkPriceModal'
import { PriceListsModal } from '@renderer/components/products/PriceListsModal'
import { CatalogManagerModal } from '@renderer/components/products/CatalogManagerModal'
import { ProductFormModal } from '@renderer/components/products/ProductFormModal'
import type { ProductFormMode } from '@renderer/components/products/product-form-model'
import { StockMovementsModal } from '@renderer/components/products/StockMovementsModal'
import { TableSurface } from '@renderer/components/TableSurface'
import { ImportButton } from '@renderer/components/import/ImportButton'
import { ImportTemplateButton } from '@renderer/components/import/ImportTemplateButton'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { withoutPaging } from '@renderer/components/export/export-model'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { AppList } from '@renderer/components/list/AppList'
import type { RowAction } from '@renderer/components/list/list-model'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { useNewRecordShortcut } from '@renderer/components/shortcuts/useNewRecordShortcut'
import type { ProductRecord } from '@shared/types/product'
import { formatTL } from '@shared/utils/currency'
import {
  INITIAL_FILTERS,
  LOW_STOCK_TEXT,
  type ListState,
  PAGE_SIZE_OPTIONS,
  type ProductListFilters,
  STATUS_FILTER_OPTIONS,
  UNIT_FILTER_OPTIONS,
  loadProducts,
  lowStockHint,
  orDash,
  stockLevel,
  toListRequest,
  vatText,
  withFilterChange
} from './products/products-list-model'

const SEARCH_DEBOUNCE_MS = 300

/** Ürün/stok sayfası (tablo stili): arama, birim ve durum süzgeci, sunucu tarafı sayfalama. */
export function ProductsPage(): React.JSX.Element {
  const [filters, setFilters] = useState<ProductListFilters>(INITIAL_FILTERS)
  const [searchText, setSearchText] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; state: ListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formTarget, setFormTarget] = useState<ProductFormMode | null>(null)
  const [movementsOf, setMovementsOf] = useState<ProductRecord | null>(null)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [priceListsOpen, setPriceListsOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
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
    void loadProducts(window.api.product, filters).then((next) => {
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
    async (record: ProductRecord): Promise<void> => {
      setActionError(null)
      try {
        const result = await window.api.product.archive({ id: record.id })
        if (result.ok) reload()
        else setActionError(result.message)
      } catch {
        setActionError('Ürün pasife alınamadı. Tekrar deneyin.')
      }
    },
    [reload]
  )

  useNewRecordShortcut(() => {
    setFormTarget({ mode: 'create' })
  })

  const columns: ColumnsType<ProductRecord> = [
    {
      title: 'Stok kodu',
      dataIndex: 'code',
      width: 110,
      responsive: ['xl'],
      render: (v: string | null) => orDash(v)
    },
    {
      title: 'Barkod',
      dataIndex: 'barcode',
      width: 140,
      responsive: ['xxl'],
      render: (v: string | null) => orDash(v)
    },
    { title: 'Ürün adı', dataIndex: 'name', ellipsis: true },
    { title: 'Birim', dataIndex: 'unit', width: 72 },
    {
      title: 'KDV',
      dataIndex: 'vatRate',
      ...MONEY_COLUMN,
      width: 64,
      render: (v: number) => vatText(v)
    },
    {
      title: 'Alış fiyatı',
      dataIndex: 'purchasePrice',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      responsive: ['xl'],
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Satış fiyatı',
      dataIndex: 'salePrice',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Stok',
      key: 'stock',
      width: 170,
      render: (_: unknown, record) => (
        <Space size={6}>
          <span className="mht-money">{String(record.stockQuantity)}</span>
          {stockLevel(record) === 'low' ? (
            <Tooltip title={lowStockHint(record.criticalStockLevel)}>
              <Tag color="warning" icon={<WarningOutlined />}>
                {LOW_STOCK_TEXT}
              </Tag>
            </Tooltip>
          ) : null}
        </Space>
      )
    },
    {
      title: 'Durum',
      dataIndex: 'isActive',
      width: LIST_COLUMN_WIDTH.status,
      render: (active: boolean) => (active ? <Tag color="success">Aktif</Tag> : <Tag>Pasif</Tag>)
    }
  ]

  const rowActions = (record: ProductRecord): RowAction<ProductRecord>[] => [
    {
      key: 'edit',
      label: 'Düzenle',
      onSelect: () => {
        setFormTarget({ mode: 'edit', record })
      }
    },
    {
      key: 'movements',
      label: 'Stok hareketleri',
      onSelect: () => {
        setMovementsOf(record)
      }
    },
    ...(record.isActive
      ? [
          {
            key: 'archive',
            label: 'Pasife al',
            confirm: {
              title: 'Ürün pasife alınsın mı?',
              description: 'Kayıt silinmez; listede pasif olarak görünür.',
              okText: 'Pasife al'
            },
            onSelect: () => {
              void archive(record)
            }
          }
        ]
      : [])
  ]

  const toolbar = (
    <div className="mht-list-toolbar">
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Ad, kod veya barkod ile ara"
        aria-label="Ürün ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ flex: '1 1 200px', maxWidth: 300, minWidth: 160 }}
      />
      <Select
        aria-label="Birim"
        value={filters.unit}
        options={UNIT_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(unit) => {
          setFilters((c) => withFilterChange(c, { unit }))
        }}
        style={{ width: 130 }}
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
      <ImportButton kind="product" onImported={reload} />
      <ImportTemplateButton kind="product" />
      <ExportButton target={{ list: 'product', filters: withoutPaging(toListRequest(filters)) }} />
      <Button
        onClick={() => {
          setPriceListsOpen(true)
        }}
      >
        Fiyat listeleri
      </Button>
      <Button
        onClick={() => {
          setBulkOpen(true)
        }}
      >
        Toplu fiyat güncelle
      </Button>
      <Button
        onClick={() => {
          setCatalogOpen(true)
        }}
      >
        Depo, kategori, birim
      </Button>
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => {
          setFormTarget({ mode: 'create' })
        }}
      >
        Yeni ürün/stok
      </Button>
    </div>
  )

  const body = (
    <AppList<ProductRecord>
      state={state}
      columns={columns}
      rowKey="id"
      onOpen={setMovementsOf}
      actions={rowActions}
      rowLabel={(r) => r.name}
      selectedKey={movementsOf?.id ?? null}
      pagination={{
        page: filters.page,
        pageSize: filters.pageSize,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onChange: (page, pageSize) => {
          setFilters((c) => ({ ...c, page, pageSize }))
        }
      }}
      labels={{
        loading: 'Ürünler yükleniyor',
        emptyTitle: 'Henüz ürün kaydı bulunmuyor',
        emptyHint: 'Ürün ve stok kartları eklenince burada listelenir',
        emptyFilteredTitle: 'Aramaya uyan ürün bulunamadı',
        emptyFilteredHint: 'Arama metnini veya süzgeçleri değiştirin',
        totalNoun: 'ürün',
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
      <StockMovementsModal
        product={movementsOf}
        onClose={() => {
          setMovementsOf(null)
        }}
      />
      <ProductFormModal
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
      <PriceListsModal
        open={priceListsOpen}
        onClose={() => {
          setPriceListsOpen(false)
        }}
      />
      <BulkPriceModal
        open={bulkOpen}
        onClose={() => {
          setBulkOpen(false)
        }}
        onApplied={(text) => {
          setBulkOpen(false)
          void messageApi.success(text)
          reload()
        }}
      />
      <CatalogManagerModal
        open={catalogOpen}
        onClose={() => {
          setCatalogOpen(false)
        }}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ürün/stok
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
