import { Alert, Button, Checkbox, Form, Input, Select, Space, Table, Tag } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import type { IpcResponse } from '@shared/ipc/contract'
import { formatTL } from '@shared/utils/currency'
import {
  EMPTY_LIST_FORM,
  type ListFormErrors,
  type ListFormValues,
  PRICE_LIST_LOAD_ERROR,
  type ProductOption,
  convertListForm,
  loadProductOptions
} from './price-lists-model'

type Summary = IpcResponse<'price-list:list'>['items'][number]

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: Summary[] }

interface Props {
  open: boolean
  onClose: () => void
}

const COLUMNS: ColumnsType<Summary> = [
  { title: 'Liste', dataIndex: 'name' },
  { title: 'Ürün', dataIndex: 'itemCount', width: 80, align: 'right' },
  { title: 'Cari', dataIndex: 'partyCount', width: 80, align: 'right' },
  {
    title: 'Durum',
    dataIndex: 'isActive',
    width: 90,
    render: (active: boolean) => (
      <Tag color={active ? 'success' : 'default'}>{active ? 'Aktif' : 'Pasif'}</Tag>
    )
  }
]

/** Fiyat listeleri (S7-A5.3): liste, ürün başına özel satış fiyatı ve listeyi kullanan cariler. */
export function PriceListsModal({ open, onClose }: Props): React.JSX.Element {
  const [editing, setEditing] = useState<ListFormValues | null>(null)
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    window.api.priceList
      .list()
      .then((r) => {
        if (cancelled) return
        setState(
          r.ok ? { status: 'ready', items: r.data.items } : { status: 'error', message: r.message }
        )
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', message: PRICE_LIST_LOAD_ERROR })
      })
    return () => {
      cancelled = true
    }
  }, [open, reloadKey])

  const startEdit = useCallback(async (id: number) => {
    const r = await window.api.priceList.get({ id })
    if (!r.ok) {
      setState({ status: 'error', message: r.message })
      return
    }
    setEditing({
      id: r.data.id,
      name: r.data.name,
      isActive: r.data.isActive,
      rows: r.data.items.map((i) => ({
        productId: i.productId,
        label: `${i.code ? `${i.code} · ` : ''}${i.name}`,
        priceText: formatTL(i.price, { symbol: false })
      })),
      partyIds: r.data.parties.map((p) => p.id)
    })
  }, [])

  const close = (): void => {
    setEditing(null)
    onClose()
  }

  let body: React.JSX.Element
  if (editing) {
    body = (
      <ListEditor
        initial={editing}
        onCancel={() => {
          setEditing(null)
        }}
        onSaved={() => {
          setEditing(null)
          setState({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  } else if (state.status === 'loading') {
    body = <LoadingState message="Fiyat listeleri yükleniyor" />
  } else if (state.status === 'error') {
    body = (
      <ErrorState
        message={state.message}
        hint="Yeniden deneyin"
        onRetry={() => {
          setState({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  } else {
    body = (
      <Space orientation="vertical" style={{ width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            type="primary"
            onClick={() => {
              setEditing(EMPTY_LIST_FORM)
            }}
          >
            Yeni liste
          </Button>
        </div>
        {state.items.length === 0 ? (
          <EmptyState
            title="Henüz fiyat listesi yok"
            description="Müşteriye özel fiyatlar için liste ekleyin; listeye bağlı cariye satış faturasında bu fiyatlar önerilir"
          />
        ) : (
          <Table<Summary>
            size="small"
            rowKey="id"
            pagination={false}
            columns={[
              ...COLUMNS,
              {
                title: '',
                key: 'edit',
                width: 80,
                render: (_: unknown, r: Summary) => (
                  <Button
                    size="small"
                    aria-label={`${r.name} listesini düzenle`}
                    onClick={() => {
                      void startEdit(r.id)
                    }}
                  >
                    Düzenle
                  </Button>
                )
              }
            ]}
            dataSource={state.items}
          />
        )}
      </Space>
    )
  }

  return (
    <ExpandableModal
      open={open}
      title="Fiyat listeleri"
      footer={null}
      destroyOnHidden
      mask={{ closable: false }}
      width={760}
      onCancel={close}
    >
      {body}
    </ExpandableModal>
  )
}

interface EditorProps {
  initial: ListFormValues
  onCancel: () => void
  onSaved: () => void
}

function ListEditor({ initial, onCancel, onSaved }: EditorProps): React.JSX.Element {
  const [values, setValues] = useState<ListFormValues>(initial)
  const [errors, setErrors] = useState<ListFormErrors>({ rows: {} })
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [products, setProducts] = useState<
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; options: ProductOption[] }
  >({ status: 'loading' })
  const [parties, setParties] = useState<{ value: number; label: string }[]>([])

  useEffect(() => {
    let cancelled = false
    void loadProductOptions(window.api.product).then((r) => {
      if (!cancelled)
        setProducts(
          r.ok ? { status: 'ready', options: r.options } : { status: 'error', message: r.message }
        )
    })
    window.api.accountParty
      .list({ isActive: true, page: 1, pageSize: 200 })
      .then((r) => {
        if (!cancelled && r.ok) {
          setParties(
            r.data.items
              .filter((p) => p.type !== 'SUPPLIER')
              .map((p) => ({ value: p.id, label: p.name }))
          )
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const submit = async (): Promise<void> => {
    setFormError(null)
    const converted = convertListForm(values)
    if (!converted.ok) {
      setErrors(converted.errors)
      return
    }
    setErrors({ rows: {} })
    setSaving(true)
    try {
      const result = await window.api.priceList.save(converted.request)
      if (result.ok) {
        onSaved()
        return
      }
      const name = result.fieldErrors?.name?.[0]
      if (name !== undefined) setErrors({ name, rows: {} })
      setFormError(result.message)
    } catch {
      setFormError('Liste kaydedilemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
    }
  }

  const options = products.status === 'ready' ? products.options : []
  const cardPrice = (id: number): number | undefined => options.find((o) => o.id === id)?.salePrice
  const taken = new Set(values.rows.map((r) => r.productId))

  return (
    <Form
      layout="vertical"
      noValidate
      onFinish={() => {
        void submit()
      }}
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 12 }} />
      ) : null}
      <Form.Item
        htmlFor="price-list-name"
        label="Liste adı"
        required
        validateStatus={errors.name ? 'error' : undefined}
        help={errors.name}
      >
        <Input
          id="price-list-name"
          autoFocus
          maxLength={60}
          value={values.name}
          onChange={(e) => {
            setValues((v) => ({ ...v, name: e.target.value }))
          }}
        />
      </Form.Item>
      <Form.Item>
        <Checkbox
          checked={values.isActive}
          onChange={(e) => {
            setValues((v) => ({ ...v, isActive: e.target.checked }))
          }}
        >
          Aktif (pasif liste faturada önerilmez)
        </Checkbox>
      </Form.Item>
      <Form.Item htmlFor="price-list-product" label="Ürün ekle">
        {products.status === 'error' ? (
          <Alert type="error" showIcon title={products.message} />
        ) : (
          <Select
            id="price-list-product"
            loading={products.status === 'loading'}
            placeholder="Ürün seçin"
            showSearch={{ optionFilterProp: 'label' }}
            value={null}
            options={options
              .filter((o) => !taken.has(o.id))
              .map((o) => ({ value: o.id, label: o.label }))}
            onChange={(id: number) => {
              const o = options.find((x) => x.id === id)
              if (!o) return
              setValues((v) => ({
                ...v,
                rows: [
                  ...v.rows,
                  {
                    productId: o.id,
                    label: o.label,
                    priceText: formatTL(o.salePrice, { symbol: false })
                  }
                ]
              }))
            }}
          />
        )}
      </Form.Item>
      {values.rows.length === 0 ? (
        <EmptyState
          title="Listede ürün yok"
          description="Yukarıdan ürün ekleyin; listede olmayan ürün kart fiyatını kullanır"
        />
      ) : (
        <Table
          size="small"
          rowKey="productId"
          pagination={false}
          scroll={{ y: 260 }}
          dataSource={values.rows}
          columns={[
            { title: 'Ürün', dataIndex: 'label', ellipsis: true },
            {
              title: 'Kart fiyatı',
              key: 'card',
              width: 110,
              align: 'right',
              render: (_: unknown, r) => {
                const c = cardPrice(r.productId)
                return c === undefined ? '–' : formatTL(c)
              }
            },
            {
              title: 'Liste fiyatı (KDV hariç)',
              key: 'price',
              width: 170,
              render: (_: unknown, r) => (
                <Input
                  size="small"
                  aria-label={`${r.label} liste fiyatı`}
                  status={errors.rows[r.productId] ? 'error' : undefined}
                  value={r.priceText}
                  onChange={(e) => {
                    const priceText = e.target.value
                    setValues((v) => ({
                      ...v,
                      rows: v.rows.map((x) =>
                        x.productId === r.productId ? { ...x, priceText } : x
                      )
                    }))
                  }}
                />
              )
            },
            {
              title: '',
              key: 'remove',
              width: 70,
              render: (_: unknown, r) => (
                <Button
                  size="small"
                  aria-label={`${r.label} ürününü listeden çıkar`}
                  onClick={() => {
                    setValues((v) => ({
                      ...v,
                      rows: v.rows.filter((x) => x.productId !== r.productId)
                    }))
                  }}
                >
                  Çıkar
                </Button>
              )
            }
          ]}
        />
      )}
      {Object.values(errors.rows)[0] ? (
        <Alert
          type="error"
          showIcon
          title={Object.values(errors.rows)[0]}
          style={{ marginTop: 8 }}
        />
      ) : null}
      <Form.Item
        htmlFor="price-list-parties"
        label="Bu listeyi kullanan cariler"
        style={{ marginTop: 12 }}
      >
        <Select
          id="price-list-parties"
          mode="multiple"
          placeholder="Cari seçin (bir cari tek listeye bağlıdır)"
          options={parties}
          value={values.partyIds}
          showSearch={{ optionFilterProp: 'label' }}
          onChange={(partyIds: number[]) => {
            setValues((v) => ({ ...v, partyIds }))
          }}
        />
      </Form.Item>
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onCancel}>Vazgeç</Button>
        <Button type="primary" htmlType="submit" loading={saving}>
          Kaydet
        </Button>
      </Space>
    </Form>
  )
}
