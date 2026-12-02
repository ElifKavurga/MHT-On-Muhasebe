import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input, Select, Space, Table, Typography } from 'antd'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { SHORTCUTS } from '@renderer/shortcuts'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { INVOICE_TYPE_LABELS, INVOICE_TYPES } from '@shared/types/invoice'
import type { ProductRecord } from '@shared/types/product'
import { VAT_RATES } from '@shared/types/product'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import { formatTL } from '@shared/utils/currency'
import {
  type FormErrors,
  type InvoiceFormTarget,
  type InvoiceFormValues,
  DRAFT_SAVE_FAILED_MESSAGE,
  LOOKUP_FAILED_MESSAGE,
  NUMBER_HINT,
  SAVE_FAILED_MESSAGE,
  convertFormValues,
  draftSuccessMessage,
  emptyItem,
  errorsAfterRemoving,
  formTitle,
  isPartyLocked,
  liveTotals,
  mergeParties,
  partyTypesFor,
  productDefaults,
  serverFieldErrors,
  successMessage,
  valuesFor
} from './invoice-form-model'

interface InvoiceFormModalProps {
  /** `null` ise pencere kapalıdır. */
  target: InvoiceFormTarget | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (invoice: InvoiceDetail, notice: string) => void
}

const VAT_OPTIONS = VAT_RATES.map((rate) => ({ value: rate, label: `%${String(rate)}` }))
const TYPE_OPTIONS = INVOICE_TYPES.map((t) => ({
  value: t,
  label: `${INVOICE_TYPE_LABELS[t]} faturası`
}))

/** Yeni fatura penceresi: başlık alanları, dinamik kalemler ve canlı toplamlar. */
export function InvoiceFormModal({
  target,
  onClose,
  onSaved
}: InvoiceFormModalProps): React.JSX.Element {
  return (
    <ExpandableModal
      open={target !== null}
      title={target ? formTitle(target) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={1000}
    >
      {target ? (
        <InvoiceForm
          key={target.mode === 'edit' ? target.invoice.id : 'new'}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </ExpandableModal>
  )
}

interface PartyLoad {
  type: InvoiceFormValues['type']
  parties: AccountPartyRecord[] | null
}

function InvoiceForm({
  target,
  onClose,
  onSaved
}: {
  target: InvoiceFormTarget
  onClose: () => void
  onSaved: InvoiceFormModalProps['onSaved']
}): React.JSX.Element {
  const editing = target.mode === 'edit'
  const locked = isPartyLocked(target)
  const [formError, setFormError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FormErrors>({})
  const [products, setProducts] = useState<ProductRecord[] | null>(null)
  const [partyLoad, setPartyLoad] = useState<PartyLoad | null>(null)
  const [lookupFailed, setLookupFailed] = useState(false)
  // Carinin bağlı fiyat listesi (yalnızca satışta); yeni seçilen ürünün birim fiyatı buradan önerilir.
  const [loadedPrices, setLoadedPrices] = useState<{
    partyId: number
    name: string
    prices: Map<number, number>
  } | null>(null)

  const { control, handleSubmit, setValue, getValues, formState } = useForm<InvoiceFormValues>({
    defaultValues: valuesFor(target)
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const type = useWatch({ control, name: 'type' })
  const items = useWatch({ control, name: 'items' })
  const generalDiscount = useWatch({ control, name: 'discountTotal' })
  const totals = liveTotals(items, generalDiscount)
  const partyId = useWatch({ control, name: 'accountPartyId' })
  // Liste yalnızca şu anki satış carisine aitse geçerlidir.
  const priceList = type === 'SALES' && loadedPrices?.partyId === partyId ? loadedPrices : null

  useEffect(() => {
    if (type !== 'SALES' || partyId === null) return
    let cancelled = false
    window.api.priceList
      .partyPrices({ accountPartyId: partyId })
      .then((r) => {
        if (cancelled) return
        setLoadedPrices(
          r.ok && r.data.name !== null
            ? {
                partyId,
                name: r.data.name,
                prices: new Map(r.data.prices.map((p) => [p.productId, p.price]))
              }
            : null
        )
      })
      .catch(() => {
        // Liste fiyatı isteğe bağlıdır; alınamazsa kart fiyatı kullanılır.
        if (!cancelled) setLoadedPrices(null)
      })
    return () => {
      cancelled = true
    }
  }, [type, partyId])

  // Ürünler pencere açılınca bir kez yüklenir.
  useEffect(() => {
    let cancelled = false
    window.api.product
      .list({ pageSize: 200 })
      .then((result) => {
        if (cancelled) return
        if (result.ok) setProducts(result.data.items)
        else setLookupFailed(true)
      })
      .catch(() => {
        if (!cancelled) setLookupFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Cariler fatura türüne göre yüklenir; yükleniyor durumu türetilir (yanıtın türü seçili türle uyuşmuyorsa).
  useEffect(() => {
    let cancelled = false
    void Promise.all(
      partyTypesFor(type).map((t) => window.api.accountParty.list({ type: t, pageSize: 200 }))
    )
      .then((results) => {
        if (cancelled) return
        const lists: AccountPartyRecord[][] = []
        for (const r of results) {
          if (!r.ok) {
            setLookupFailed(true)
            return
          }
          lists.push(r.data.items)
        }
        setPartyLoad({ type, parties: mergeParties(lists) })
      })
      .catch(() => {
        if (!cancelled) setLookupFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [type])

  const parties = partyLoad?.type === type ? partyLoad.parties : null

  const clearError = (key: string): void => {
    setErrors((current) => {
      if (!(key in current)) return current
      return Object.fromEntries(Object.entries(current).filter(([k]) => k !== key))
    })
  }

  /**
   * Kaydeder. `draft` true ise taslak olarak (stok ve cariye dokunmadan), değilse onaylı fatura
   * olarak yazılır. Taslak düzenlenirken yalnızca taslak olarak kaydedilir.
   */
  const save = (draft: boolean): Promise<void> =>
    handleSubmit(async (values) => {
      setFormError(null)
      const converted = convertFormValues(values)
      if (!converted.ok) {
        setErrors(converted.fieldErrors)
        return
      }
      setErrors({})
      try {
        const result = !draft
          ? await window.api.invoice.create(converted.input)
          : target.mode === 'edit'
            ? await window.api.invoice.updateDraft({ ...converted.input, id: target.invoice.id })
            : await window.api.invoice.createDraft(converted.input)
        if (result.ok) {
          onSaved(
            result.data,
            draft ? draftSuccessMessage(target.mode) : successMessage(result.data.invoiceNumber)
          )
          return
        }
        setErrors(serverFieldErrors(result.fieldErrors))
        setFormError(result.message)
      } catch {
        setFormError(draft ? DRAFT_SAVE_FAILED_MESSAGE : SAVE_FAILED_MESSAGE)
      }
    })()

  const field = (
    key: 'issueDate' | 'dueDate' | 'invoiceNumber',
    label: string,
    options: { required?: boolean; help?: string; placeholder?: string; maxLength: number }
  ): React.JSX.Element => (
    <Controller
      name={key}
      control={control}
      render={({ field: f }) => (
        <Form.Item
          htmlFor={`invoice-${f.name}`}
          label={label}
          required={options.required ?? false}
          validateStatus={errors[key] ? 'error' : undefined}
          help={errors[key] ?? options.help}
        >
          <Input
            {...f}
            id={`invoice-${f.name}`}
            maxLength={options.maxLength}
            {...(options.placeholder ? { placeholder: options.placeholder } : {})}
            onChange={(e) => {
              f.onChange(e)
              clearError(key)
            }}
          />
        </Form.Item>
      )}
    />
  )

  const itemError = (index: number, name: string): string | undefined =>
    errors[`items.${String(index)}.${name}`]

  const columns: ColumnsType<(typeof fields)[number]> = [
    {
      title: 'Ürün',
      key: 'product',
      width: 220,
      render: (_: unknown, __, index) => (
        <Controller
          name={`items.${String(index)}.productId` as `items.${number}.productId`}
          control={control}
          render={({ field: f }) => (
            <Form.Item
              style={{ margin: 0 }}
              validateStatus={itemError(index, 'productId') ? 'error' : undefined}
              help={itemError(index, 'productId')}
            >
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                aria-label="Ürün"
                placeholder="Ürün seçin"
                loading={products === null && !lookupFailed}
                value={f.value}
                options={(products ?? []).map((p) => ({
                  value: p.id,
                  label: p.code ? `${p.code} · ${p.name}` : p.name
                }))}
                onChange={(id: number) => {
                  f.onChange(id)
                  clearError(`items.${String(index)}.productId`)
                  const product = products?.find((p) => p.id === id)
                  if (product) {
                    const defaults = productDefaults(
                      getValues('type'),
                      product,
                      priceList?.prices.get(product.id) ?? null
                    )
                    setValue(`items.${index}.unitPrice`, defaults.unitPrice)
                    setValue(`items.${index}.vatRate`, defaults.vatRate)
                  }
                }}
                style={{ width: '100%', minWidth: 200 }}
              />
            </Form.Item>
          )}
        />
      )
    },
    {
      title: 'Miktar',
      key: 'quantity',
      width: 100,
      render: (_: unknown, __, index) => (
        <Controller
          name={`items.${String(index)}.quantity` as `items.${number}.quantity`}
          control={control}
          render={({ field: f }) => (
            <Form.Item
              style={{ margin: 0 }}
              validateStatus={itemError(index, 'quantity') ? 'error' : undefined}
              help={itemError(index, 'quantity')}
            >
              <Input
                {...f}
                aria-label="Miktar"
                inputMode="numeric"
                maxLength={7}
                className="mht-money-input"
                onChange={(e) => {
                  f.onChange(e)
                  clearError(`items.${String(index)}.quantity`)
                }}
              />
            </Form.Item>
          )}
        />
      )
    },
    {
      title: 'Birim fiyat',
      key: 'unitPrice',
      width: 180,
      render: (_: unknown, __, index) => (
        <Controller
          name={`items.${String(index)}.unitPrice` as `items.${number}.unitPrice`}
          control={control}
          render={({ field: f }) => (
            <Form.Item
              style={{ margin: 0 }}
              validateStatus={itemError(index, 'unitPrice') ? 'error' : undefined}
              help={itemError(index, 'unitPrice')}
            >
              <Input
                {...f}
                aria-label="Birim fiyat"
                suffix="₺"
                inputMode="decimal"
                maxLength={20}
                className="mht-money-input"
                onChange={(e) => {
                  f.onChange(e)
                  clearError(`items.${String(index)}.unitPrice`)
                }}
              />
            </Form.Item>
          )}
        />
      )
    },
    {
      title: 'İskonto',
      key: 'discountAmount',
      width: 140,
      render: (_: unknown, __, index) => (
        <Controller
          name={`items.${String(index)}.discountAmount` as `items.${number}.discountAmount`}
          control={control}
          render={({ field: f }) => (
            <Form.Item
              style={{ margin: 0 }}
              validateStatus={itemError(index, 'discountAmount') ? 'error' : undefined}
              help={itemError(index, 'discountAmount')}
            >
              <Input
                {...f}
                aria-label="Kalem iskontosu"
                suffix="₺"
                inputMode="decimal"
                maxLength={20}
                className="mht-money-input"
                onChange={(e) => {
                  f.onChange(e)
                  clearError(`items.${String(index)}.discountAmount`)
                }}
              />
            </Form.Item>
          )}
        />
      )
    },
    {
      title: 'KDV',
      key: 'vatRate',
      width: 90,
      render: (_: unknown, __, index) => (
        <Controller
          name={`items.${String(index)}.vatRate` as `items.${number}.vatRate`}
          control={control}
          render={({ field: f }) => (
            <Form.Item
              style={{ margin: 0 }}
              validateStatus={itemError(index, 'vatRate') ? 'error' : undefined}
              help={itemError(index, 'vatRate')}
            >
              <Select {...f} aria-label="KDV oranı" options={VAT_OPTIONS} />
            </Form.Item>
          )}
        />
      )
    },
    {
      title: 'Satır toplamı',
      key: 'lineTotal',
      ...MONEY_COLUMN,
      render: (_: unknown, __, index) => formatTL(totals.lines[index] ?? 0)
    },
    {
      title: '',
      key: 'remove',
      width: 44,
      render: (_: unknown, __, index) => (
        <Button
          type="text"
          aria-label="Satırı sil"
          icon={<DeleteOutlined />}
          disabled={fields.length === 1}
          onClick={() => {
            remove(index)
            setErrors((current) => errorsAfterRemoving(current, index))
          }}
        />
      )
    }
  ]

  return (
    <Form
      layout="vertical"
      noValidate
      onFinish={() => {
        void save(editing)
      }}
      onKeyDown={(e) => {
        // Ctrl+S taslak olarak kaydeder, Ctrl+Enter faturayı onaylı kaydeder; Esc pencere tarafından kapatılır.
        if (e.ctrlKey && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void save(true)
        } else if (e.ctrlKey && e.key === 'Enter' && !editing) {
          e.preventDefault()
          void save(false)
        }
      }}
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
      ) : null}
      {lookupFailed ? (
        <Alert type="error" showIcon title={LOOKUP_FAILED_MESSAGE} style={{ marginBottom: 16 }} />
      ) : null}
      <div className="mht-form-grid">
        <Controller
          name="type"
          control={control}
          render={({ field: f }) => (
            <Form.Item
              htmlFor={`invoice-${f.name}`}
              label="Fatura türü"
              required
              validateStatus={errors.type ? 'error' : undefined}
              help={errors.type}
            >
              <Select
                {...f}
                id={`invoice-${f.name}`}
                disabled={locked}
                options={TYPE_OPTIONS}
                onChange={(next: InvoiceFormValues['type']) => {
                  f.onChange(next)
                  // Cari listesi türe göre değişir; önceki seçim geçersiz olabilir.
                  setValue('accountPartyId', null)
                  clearError('type')
                }}
              />
            </Form.Item>
          )}
        />
        <Controller
          name="accountPartyId"
          control={control}
          render={({ field: f }) => (
            <Form.Item
              label="Cari"
              required
              validateStatus={errors.accountPartyId ? 'error' : undefined}
              help={errors.accountPartyId}
            >
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                aria-label="Cari"
                placeholder={type === 'SALES' ? 'Müşteri seçin' : 'Tedarikçi seçin'}
                loading={!locked && parties === null && !lookupFailed}
                disabled={locked}
                value={f.value}
                options={
                  locked && target.mode === 'create' && target.accountPartyId !== undefined
                    ? [{ value: target.accountPartyId, label: target.accountPartyName ?? '' }]
                    : (parties ?? []).map((p) => ({ value: p.id, label: p.name }))
                }
                onChange={(id: number) => {
                  f.onChange(id)
                  clearError('accountPartyId')
                }}
              />
              {priceList ? (
                <Typography.Text type="secondary" style={{ fontSize: 14 }}>
                  Fiyat listesi: {priceList.name}. Yeni eklenen ürünün birim fiyatı listeden gelir;
                  değiştirebilirsiniz.
                </Typography.Text>
              ) : null}
            </Form.Item>
          )}
        />
        {field('issueDate', 'Fatura tarihi', {
          required: true,
          maxLength: 10,
          placeholder: 'GG.AA.YYYY'
        })}
        {field('dueDate', 'Vade tarihi', { maxLength: 10, placeholder: 'GG.AA.YYYY' })}
        {field('invoiceNumber', 'Fatura numarası', { help: NUMBER_HINT, maxLength: 30 })}
        <Controller
          name="description"
          control={control}
          render={({ field: f }) => (
            <Form.Item
              htmlFor={`invoice-${f.name}`}
              label="Açıklama"
              validateStatus={errors.description ? 'error' : undefined}
              help={errors.description}
            >
              <Input
                {...f}
                id={`invoice-${f.name}`}
                maxLength={300}
                onChange={(e) => {
                  f.onChange(e)
                  clearError('description')
                }}
              />
            </Form.Item>
          )}
        />
      </div>

      <Table
        size="small"
        rowKey="id"
        pagination={false}
        scroll={tableScroll(columns)}
        columns={columns}
        dataSource={fields}
        style={{ marginBottom: 8 }}
      />
      {errors.items ? (
        <Typography.Text type="danger" role="alert">
          {errors.items}
        </Typography.Text>
      ) : null}
      <Button
        icon={<PlusOutlined />}
        onClick={() => {
          append(emptyItem())
          clearError('items')
        }}
        style={{ marginTop: 8 }}
      >
        Satır ekle
      </Button>

      <div className="mht-invoice-summary">
        <Controller
          name="discountTotal"
          control={control}
          render={({ field: f }) => (
            <Form.Item
              htmlFor={`invoice-${f.name}`}
              label="Genel iskonto"
              style={{ width: 200, margin: 0 }}
              validateStatus={errors.discountTotal ? 'error' : undefined}
              help={errors.discountTotal ?? 'Kalemlere oranlanarak dağıtılır'}
            >
              <Input
                {...f}
                id={`invoice-${f.name}`}
                suffix="₺"
                inputMode="decimal"
                maxLength={20}
                className="mht-money-input"
                onChange={(e) => {
                  f.onChange(e)
                  clearError('discountTotal')
                }}
              />
            </Form.Item>
          )}
        />
        <dl aria-label="Fatura toplamları">
          <div>
            <dt>Tutar (iskontosuz)</dt>
            <dd className="mht-money">{formatTL(totals.grossTotal)}</dd>
          </div>
          <div>
            <dt>Toplam iskonto</dt>
            <dd className="mht-money">{formatTL(totals.discountTotal)}</dd>
          </div>
          <div>
            <dt>Ara toplam</dt>
            <dd className="mht-money">{formatTL(totals.subtotal)}</dd>
          </div>
          <div>
            <dt>KDV toplamı</dt>
            <dd className="mht-money">{formatTL(totals.vatTotal)}</dd>
          </div>
          <div>
            <dt>
              <strong>Genel toplam</strong>
            </dt>
            <dd className="mht-money">
              <strong>{formatTL(totals.grandTotal)}</strong>
            </dd>
          </div>
        </dl>
      </div>

      <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button
          htmlType="button"
          loading={formState.isSubmitting}
          onClick={() => {
            void save(true)
          }}
        >
          Taslak olarak kaydet ({SHORTCUTS.save})
        </Button>
        {editing ? null : (
          <Button type="primary" htmlType="submit" loading={formState.isSubmitting}>
            Kaydet ve onayla ({SHORTCUTS.confirm})
          </Button>
        )}
      </Space>
    </Form>
  )
}
