import { Alert, Button, Form, Input, Modal, Radio, Select, Space, Table } from 'antd'
import { useEffect, useState } from 'react'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import type { BulkPriceResponse } from '@shared/schemas/price-list'
import { formatTL } from '@shared/utils/currency'
import {
  type BulkErrors,
  type BulkValues,
  INITIAL_BULK,
  type ProductOption,
  bulkNotice,
  convertBulk,
  loadProductOptions
} from './price-lists-model'

interface Props {
  open: boolean
  onClose: () => void
  /** Uygulama sonrası: bildirim metni. */
  onApplied: (notice: string) => void
}

type Loaded =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; products: ProductOption[]; lists: { value: number; label: string }[] }

/**
 * Toplu fiyat güncelleme (S7-A5.3): hedef (kart satış fiyatı veya liste), seçili ürünler, yüzde veya
 * tutar. Uygulamadan önce eski/yeni fiyat önizlemesi gösterilir; önizleme hiçbir şey yazmaz.
 */
export function BulkPriceModal({ open, onClose, onApplied }: Props): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="Toplu fiyat güncelle"
      footer={null}
      destroyOnHidden
      mask={{ closable: false }}
      width={720}
      onCancel={onClose}
    >
      <BulkForm onClose={onClose} onApplied={onApplied} />
    </Modal>
  )
}

function BulkForm({ onClose, onApplied }: Omit<Props, 'open'>): React.JSX.Element {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [values, setValues] = useState<BulkValues>(INITIAL_BULK)
  const [errors, setErrors] = useState<BulkErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [preview, setPreview] = useState<BulkPriceResponse | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      loadProductOptions(window.api.product),
      window.api.priceList.list().catch(() => null)
    ]).then(([products, lists]) => {
      if (cancelled) return
      if (!products.ok) {
        setLoaded({ status: 'error', message: products.message })
      } else if (lists?.ok !== true) {
        setLoaded({ status: 'error', message: 'Fiyat listeleri yüklenemedi' })
      } else {
        setLoaded({
          status: 'ready',
          products: products.options,
          lists: lists.data.items.map((l) => ({ value: l.id, label: l.name }))
        })
      }
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const change = (patch: Partial<BulkValues>): void => {
    setValues((v) => ({ ...v, ...patch }))
    setPreview(null) // Ayar değişince eski önizleme geçersizdir.
    setErrors({})
  }

  const run = async (apply: boolean): Promise<void> => {
    setFormError(null)
    const converted = convertBulk(values, apply)
    if (!converted.ok) {
      setErrors(converted.errors)
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const result = await window.api.priceList.bulkUpdate(converted.request)
      if (!result.ok) {
        setFormError(result.message)
        return
      }
      if (apply) {
        onApplied(bulkNotice(result.data.rows.length, values.target === 'card' ? 'card' : 'list'))
        return
      }
      setPreview(result.data)
    } catch {
      setFormError('Fiyatlar güncellenemedi. Tekrar deneyin.')
    } finally {
      setBusy(false)
    }
  }

  if (loaded.status === 'loading') return <LoadingState message="Ürünler yükleniyor" />
  if (loaded.status === 'error') {
    return (
      <ErrorState
        message={loaded.message}
        hint="Yeniden deneyin"
        onRetry={() => {
          setLoaded({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }

  const allIds = loaded.products.map((p) => p.id)
  return (
    <Form
      layout="vertical"
      noValidate
      onFinish={() => {
        void run(false)
      }}
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 12 }} />
      ) : null}
      <Form.Item htmlFor="bulk-target" label="Güncellenecek fiyat">
        <Select
          id="bulk-target"
          value={values.target}
          options={[
            { value: 'card', label: 'Ürün kartı satış fiyatı' },
            ...loaded.lists.map((l) => ({ value: l.value, label: `Liste: ${l.label}` }))
          ]}
          onChange={(target: 'card' | number) => {
            change({ target })
          }}
        />
      </Form.Item>
      <Form.Item
        htmlFor="bulk-products"
        label="Ürünler"
        required
        validateStatus={errors.productIds ? 'error' : undefined}
        help={errors.productIds}
        extra={`${String(values.productIds.length)} / ${String(allIds.length)} ürün seçili`}
      >
        <Select
          id="bulk-products"
          mode="multiple"
          maxTagCount={4}
          placeholder="Ürün seçin"
          showSearch={{ optionFilterProp: 'label' }}
          options={loaded.products.map((p) => ({ value: p.id, label: p.label }))}
          value={values.productIds}
          onChange={(productIds: number[]) => {
            change({ productIds })
          }}
        />
        <Space style={{ marginTop: 6 }}>
          <Button
            size="small"
            onClick={() => {
              change({ productIds: allIds })
            }}
          >
            Tüm aktif ürünler
          </Button>
          <Button
            size="small"
            onClick={() => {
              change({ productIds: [] })
            }}
          >
            Seçimi temizle
          </Button>
        </Space>
      </Form.Item>
      <Space align="start" size="large" wrap>
        <Form.Item label="Yöntem">
          <Radio.Group
            value={values.mode}
            onChange={(e) => {
              change({ mode: e.target.value as BulkValues['mode'], valueText: '' })
            }}
          >
            <Radio value="percent">Yüzde</Radio>
            <Radio value="amount">Tutar</Radio>
          </Radio.Group>
        </Form.Item>
        <Form.Item
          htmlFor="bulk-value"
          label={values.mode === 'percent' ? 'Yüzde (eksi indirimdir)' : 'Tutar, TL (eksi azaltır)'}
          required
          validateStatus={errors.valueText ? 'error' : undefined}
          help={errors.valueText}
        >
          <Input
            id="bulk-value"
            style={{ width: 160 }}
            placeholder={values.mode === 'percent' ? '10 veya -5,5' : '2,50 veya -2,50'}
            value={values.valueText}
            onChange={(e) => {
              change({ valueText: e.target.value })
            }}
          />
        </Form.Item>
        <Form.Item htmlFor="bulk-rounding" label="Yuvarlama">
          <Select
            id="bulk-rounding"
            style={{ width: 170 }}
            value={values.rounding}
            options={[
              { value: 'kurus', label: 'En yakın kuruş' },
              { value: 'lira', label: 'En yakın tam lira' }
            ]}
            onChange={(rounding: BulkValues['rounding']) => {
              change({ rounding })
            }}
          />
        </Form.Item>
      </Space>
      {preview ? (
        <Table
          size="small"
          rowKey="productId"
          pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
          dataSource={preview.rows}
          style={{ marginBottom: 12 }}
          columns={[
            { title: 'Ürün', dataIndex: 'name', ellipsis: true },
            {
              title: 'Eski fiyat',
              dataIndex: 'oldPrice',
              align: 'right',
              width: 120,
              render: (v: number) => formatTL(v)
            },
            {
              title: 'Yeni fiyat',
              dataIndex: 'newPrice',
              align: 'right',
              width: 120,
              render: (v: number) => formatTL(v)
            }
          ]}
        />
      ) : null}
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç</Button>
        <Button htmlType="submit" loading={busy && preview === null}>
          Önizle
        </Button>
        <Button
          type="primary"
          disabled={preview === null}
          loading={busy && preview !== null}
          onClick={() => {
            void run(true)
          }}
        >
          {preview ? `${String(preview.rows.length)} ürüne uygula` : 'Uygula'}
        </Button>
      </Space>
    </Form>
  )
}
