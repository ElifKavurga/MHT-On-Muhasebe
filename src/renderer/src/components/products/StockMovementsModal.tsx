import { Table, Tag } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import type { StockMovementItem } from '@shared/schemas/stock-movement'
import type { ProductRecord } from '@shared/types/product'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  MOVEMENT_PAGE_SIZE,
  MOVEMENT_TYPE_TAG,
  type MovementState,
  loadProductMovements,
  movementSource,
  signedQuantity
} from './stock-movements-model'

interface StockMovementsModalProps {
  /** `null` ise pencere kapalıdır. */
  product: ProductRecord | null
  onClose: () => void
}

const COLUMNS: ColumnsType<StockMovementItem> = [
  { title: 'Tarih', dataIndex: 'date', width: 100, render: (v: string) => formatDate(v) },
  {
    title: 'Hareket',
    dataIndex: 'type',
    width: 90,
    render: (type: StockMovementItem['type']) => (
      <Tag color={MOVEMENT_TYPE_TAG[type].color}>{MOVEMENT_TYPE_TAG[type].text}</Tag>
    )
  },
  {
    title: 'Miktar',
    key: 'quantity',
    ...MONEY_COLUMN,
    width: 90,
    render: (_: unknown, record) => signedQuantity(record)
  },
  {
    title: 'Birim fiyat',
    dataIndex: 'unitPrice',
    ...MONEY_COLUMN,
    render: (v: number) => formatTL(v)
  },
  {
    title: 'Fatura',
    key: 'invoice',
    width: 140,
    render: (_: unknown, record) => movementSource(record)
  },
  {
    title: 'Açıklama',
    dataIndex: 'description',
    width: 180,
    ellipsis: true,
    render: (v: string | null) => v ?? '—'
  }
]

/** Seçili ürünün stok giriş/çıkış geçmişi (salt okunur, sunucu tarafı sayfalama). */
export function StockMovementsModal({
  product,
  onClose
}: StockMovementsModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={product !== null}
      title={product ? `Stok hareketleri: ${product.name}` : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      width={820}
    >
      {product ? <MovementList productId={product.id} /> : null}
    </ExpandableModal>
  )
}

function MovementList({ productId }: { productId: number }): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: MovementState } | null>(null)

  // Yükleniyor durumu istek anahtarından türetilir; eski yanıt yok sayılır.
  const requestKey = JSON.stringify([productId, page, reloadKey])
  const state: MovementState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadProductMovements(window.api.stockMovement, productId, page).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [productId, page, requestKey])

  switch (state.status) {
    case 'loading':
      return <LoadingState message="Stok hareketleri yükleniyor" />
    case 'error':
      return (
        <ErrorState
          message={state.message}
          hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
          onRetry={() => {
            setReloadKey((n) => n + 1)
          }}
        />
      )
    case 'empty':
      return (
        <EmptyState
          title="Bu ürün için stok hareketi yok"
          description="Fatura kesildikçe giriş ve çıkışlar burada listelenir"
        />
      )
    case 'ready':
      return (
        <Table<StockMovementItem>
          size="small"
          rowKey="id"
          scroll={tableScroll(COLUMNS)}
          columns={COLUMNS}
          dataSource={state.items}
          pagination={{
            current: page,
            pageSize: MOVEMENT_PAGE_SIZE,
            total: state.total,
            showSizeChanger: false,
            showTotal: (total) => `Toplam ${String(total)} hareket`
          }}
          onChange={(pagination) => {
            setPage(pagination.current ?? 1)
          }}
        />
      )
  }
}
