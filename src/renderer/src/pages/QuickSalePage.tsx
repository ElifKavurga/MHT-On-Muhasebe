import { DeleteOutlined, SearchOutlined, WarningOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd'
import type { InputRef } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { TableSurface } from '@renderer/components/TableSurface'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { SHORTCUTS } from '@renderer/shortcuts'
import type { ProductRecord } from '@shared/types/product'
import { formatTL } from '@shared/utils/currency'
import {
  type Cart,
  type CartLine,
  addProduct,
  cartTotals,
  lookupProduct,
  notFoundMessage,
  removeLine,
  setQuantity,
  stockShortage
} from './quick-sale/quick-sale-model'
import { QuickSalePayModal } from './quick-sale/QuickSalePayModal'
import './quick-sale/quick-sale.css'

const SEARCH_DEBOUNCE_MS = 250

/**
 * Hızlı satış (S7-A6.1): USB barkod okuyucu klavye gibi yazar ve Enter gönderir; okutulan ürün sepete
 * eklenir, aynı ürün tekrar okutulunca adedi artar. Barkod alanı her işlemden sonra odakta kalır.
 * Sepet yalnızca ekrandadır; satış "Ödeme" penceresinde kaydedilir (S7-A6.2).
 */
export function QuickSalePage(): React.JSX.Element {
  const [cart, setCart] = useState<Cart>([])
  const [code, setCode] = useState('')
  const [scanError, setScanError] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState(false)
  const [options, setOptions] = useState<ProductRecord[]>([])
  const [searchFailed, setSearchFailed] = useState(false)
  const barcodeRef = useRef<InputRef>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    barcodeRef.current?.focus()
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const refocus = useCallback((): void => {
    barcodeRef.current?.focus()
  }, [])

  const add = (product: ProductRecord): void => {
    setCart((c) => addProduct(c, product))
    const line = cart.find((l) => l.productId === product.id)
    setAnnounce(`${product.name} eklendi, adet ${String((line?.quantity ?? 0) + 1)}`)
  }

  const scan = async (): Promise<void> => {
    const value = code.trim()
    if (value === '' || busy) return
    setBusy(true)
    setScanError(null)
    const result = await lookupProduct(window.api.product, value)
    setBusy(false)
    if (result.status === 'found') {
      add(result.product)
      setCode('')
    } else {
      setScanError(result.status === 'notFound' ? notFoundMessage(value) : result.message)
    }
    refocus()
  }

  const search = (text: string): void => {
    if (timer.current) clearTimeout(timer.current)
    if (text.trim().length < 2) {
      setOptions([])
      return
    }
    timer.current = setTimeout(() => {
      window.api.product
        .list({ search: text.trim(), isActive: true, page: 1, pageSize: 20 })
        .then((r) => {
          setSearchFailed(!r.ok)
          setOptions(r.ok ? r.data.items : [])
        })
        .catch(() => {
          setSearchFailed(true)
        })
    }, SEARCH_DEBOUNCE_MS)
  }

  const totals = cartTotals(cart)

  // Yatay kaydırma yok: ürün adı kalan genişliği alır, stok uyarısı adın altında görünür.
  const columns: ColumnsType<CartLine> = [
    {
      title: 'Ürün',
      key: 'name',
      ellipsis: true,
      render: (_: unknown, l) => {
        const name = `${l.code ? `${l.code} · ` : ''}${l.name}`
        return (
          <>
            <div className="mht-cart-name" title={name}>
              {name}
            </div>
            {stockShortage(l) > 0 ? (
              <Tag color="warning" icon={<WarningOutlined />}>
                Stokta {l.stock} var
              </Tag>
            ) : null}
          </>
        )
      }
    },
    {
      title: 'Birim fiyat',
      dataIndex: 'unitPrice',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'KDV',
      dataIndex: 'vatRate',
      width: 56,
      align: 'right',
      render: (v: number) => `%${String(v)}`
    },
    {
      title: 'Adet',
      key: 'quantity',
      width: 92,
      render: (_: unknown, l) => (
        <InputNumber
          size="small"
          min={1}
          max={9999}
          precision={0}
          style={{ width: '100%' }}
          aria-label={`${l.name} adedi`}
          value={l.quantity}
          onChange={(v) => {
            if (typeof v === 'number') setCart((c) => setQuantity(c, l.productId, v))
          }}
          onPressEnter={refocus}
        />
      )
    },
    {
      title: 'Tutar (KDV dahil)',
      key: 'total',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (_: unknown, __, index) => formatTL(totals.lines[index] ?? 0)
    },
    {
      title: '',
      key: 'remove',
      width: 48,
      render: (_: unknown, l) => (
        <Button
          size="small"
          type="text"
          icon={<DeleteOutlined />}
          aria-label={`${l.name} satırını sil`}
          onClick={() => {
            setCart((c) => removeLine(c, l.productId))
            refocus()
          }}
        />
      )
    }
  ]

  return (
    <TableSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Hızlı satış
        </Typography.Title>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <AppTableCard style={{ flex: '1 1 560px', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 12, padding: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 260px' }}>
                <Input
                  ref={barcodeRef}
                  id="quick-sale-barcode"
                  aria-label="Barkod"
                  autoComplete="off"
                  placeholder="Barkodu okutun veya stok kodu yazın, Enter"
                  prefix={<SearchOutlined />}
                  status={scanError ? 'error' : undefined}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value)
                    setScanError(null)
                  }}
                  onPressEnter={() => {
                    void scan()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && code !== '') {
                      e.stopPropagation()
                      setCode('')
                      setScanError(null)
                    }
                  }}
                />
              </div>
              <Select
                style={{ flex: '1 1 260px' }}
                aria-label="Ürün ara"
                placeholder="Barkodsuz ürün: ada göre arayın"
                showSearch={{ filterOption: false, onSearch: search }}
                value={null}
                notFoundContent={searchFailed ? 'Ürünler aranamadı' : 'Ürün bulunamadı'}
                options={options.map((p) => ({
                  value: p.id,
                  label: `${p.code ? `${p.code} · ` : ''}${p.name}`
                }))}
                onChange={(id: number) => {
                  const p = options.find((o) => o.id === id)
                  if (p) add(p)
                  setOptions([])
                  refocus()
                }}
              />
            </div>
            {scanError ? (
              <div style={{ padding: '0 12px 12px' }}>
                <Alert type="error" showIcon title={scanError} />
              </div>
            ) : null}
            <div role="status" aria-live="polite" style={{ position: 'absolute', left: -9999 }}>
              {announce}
            </div>
            {cart.length === 0 ? (
              <EmptyState
                title="Sepet boş"
                description="Barkodu okutun veya ürünü ada göre arayın; aynı ürünü tekrar okutunca adedi artar"
              />
            ) : (
              <Table<CartLine>
                size="small"
                rowKey="productId"
                pagination={false}
                columns={columns}
                dataSource={[...cart]}
              />
            )}
          </AppTableCard>
          <AppTableCard style={{ flex: '0 0 280px' }}>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Typography.Text type="secondary">
                {cart.length} kalem, {totals.quantity} adet
              </Typography.Text>
              <Row label="Ara toplam (KDV hariç)" value={formatTL(totals.subtotal)} />
              <Row label="KDV" value={formatTL(totals.vatTotal)} />
              <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 8 }}>
                <Typography.Text type="secondary">Genel toplam</Typography.Text>
                <div style={{ fontSize: 28, fontWeight: 600 }} aria-label="Genel toplam tutarı">
                  {formatTL(totals.grandTotal)}
                </div>
              </div>
              <Button
                type="primary"
                disabled={cart.length === 0}
                onClick={() => {
                  setPaying(true)
                }}
              >
                Ödeme
              </Button>
              <Popconfirm
                title="Sepet temizlensin mi?"
                okText="Temizle"
                cancelText="Vazgeç"
                disabled={cart.length === 0}
                onConfirm={() => {
                  setCart([])
                  refocus()
                }}
              >
                <Button disabled={cart.length === 0}>Sepeti temizle</Button>
              </Popconfirm>
              <Typography.Text type="secondary" style={{ fontSize: 14 }}>
                Barkod alanında {SHORTCUTS.close} yazılanı siler.
              </Typography.Text>
            </div>
          </AppTableCard>
        </div>
      </Space>
      <QuickSalePayModal
        open={paying}
        cart={cart}
        total={totals.grandTotal}
        onClose={() => {
          setPaying(false)
          refocus()
        }}
        onDone={() => {
          setPaying(false)
          setCart([])
          setCode('')
          refocus()
        }}
      />
    </TableSurface>
  )
}

function Row({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}
