import { PlusOutlined, SearchOutlined, WarningOutlined } from '@ant-design/icons'
import {
  Button,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd'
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
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll, TEXT_COLUMN_WIDTH } from '@renderer/utils/table'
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

  const columns: ColumnsType<ProductRecord> = [
    { title: 'Stok kodu', dataIndex: 'code', width: 110, render: (v: string | null) => orDash(v) },
    { title: 'Barkod', dataIndex: 'barcode', width: 140, render: (v: string | null) => orDash(v) },
    { title: 'Ürün adı', dataIndex: 'name', width: TEXT_COLUMN_WIDTH, ellipsis: true },
    { title: 'Birim', dataIndex: 'unit', width: 80 },
    {
      title: 'KDV',
      dataIndex: 'vatRate',
      ...MONEY_COLUMN,
      width: 70,
      render: (v: number) => vatText(v)
    },
    {
      title: 'Alış fiyatı',
      dataIndex: 'purchasePrice',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Satış fiyatı',
      dataIndex: 'salePrice',
      ...MONEY_COLUMN,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Stok',
      key: 'stock',
      width: 210,
      render: (_: unknown, record) => (
        <Space size={6}>
          <span className="mht-money">{String(record.stockQuantity)}</span>
          {stockLevel(record) === 'low' ? (
            <Tooltip title={`Kritik seviye: ${String(record.criticalStockLevel)}`}>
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
      width: 90,
      render: (active: boolean) => (active ? <Tag color="success">Aktif</Tag> : <Tag>Pasif</Tag>)
    },
    {
      title: 'İşlemler',
      key: 'actions',
      width: 270,
      render: (_: unknown, record) => (
        <Space size="small">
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
              setMovementsOf(record)
            }}
          >
            Stok hareketleri
          </Button>
          {record.isActive ? (
            <Popconfirm
              title="Ürün pasife alınsın mı?"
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
        placeholder="Ad, kod veya barkod ile ara"
        aria-label="Ürün ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ width: 280 }}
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
      <div style={{ flex: 1 }} />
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

  let body: React.JSX.Element
  switch (state.status) {
    case 'loading':
      body = <LoadingState message="Ürünler yükleniyor" />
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
          title="Aramaya uyan ürün bulunamadı"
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
          title="Henüz ürün kaydı bulunmuyor"
          description="Ürün ve stok kartları eklenince burada listelenir"
        />
      )
      break
    case 'ready':
      body = (
        <Table<ProductRecord>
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
            showTotal: (total) => `Toplam ${String(total)} ürün`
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
