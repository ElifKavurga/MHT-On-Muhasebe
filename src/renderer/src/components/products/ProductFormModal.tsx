import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useState } from 'react'
import { Controller, type Resolver, useForm } from 'react-hook-form'
import { SHORTCUTS } from '@renderer/shortcuts'
import { VAT_RATES, type ProductRecord } from '@shared/types/product'
import {
  type ProductFormField,
  type ProductFormMode,
  type ProductFormValues,
  codeHint,
  convertFormValues,
  formTitle,
  serverFieldErrors,
  successMessage,
  toFormValues,
  unitOptions
} from './product-form-model'

interface ProductFormModalProps {
  /** `null` ise modal kapalıdır. */
  target: ProductFormMode | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (record: ProductRecord, notice: string) => void
}

const VAT_OPTIONS = VAT_RATES.map((rate) => ({ value: rate, label: `%${String(rate)}` }))

/** Form değerlerini dönüştürüp şemayla doğrular; hatalar alan altında Türkçe gösterilir. */
const resolver: Resolver<ProductFormValues> = (values) => {
  const result = convertFormValues(values)
  if (result.ok) return { values, errors: {} }
  const errors = Object.fromEntries(
    Object.entries(result.fieldErrors).map(([name, message]) => [
      name,
      { type: 'validation', message }
    ])
  )
  return { values: {}, errors }
}

/** Ürün ekleme ve düzenleme penceresi. Stok miktarı alanı yoktur; stok hareketlerden oluşur. */
export function ProductFormModal({
  target,
  onClose,
  onSaved
}: ProductFormModalProps): React.JSX.Element {
  return (
    <Modal
      open={target !== null}
      title={target ? formTitle(target) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={640}
    >
      {target ? (
        <ProductForm
          // Hedef değişince form sıfırdan kurulur.
          key={target.mode === 'edit' ? target.record.id : 'new'}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

interface ProductFormProps {
  target: ProductFormMode
  onClose: () => void
  onSaved: (record: ProductRecord, notice: string) => void
}

function ProductForm({ target, onClose, onSaved }: ProductFormProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const defaultValues = toFormValues(target)
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<ProductFormValues>({ resolver, defaultValues })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const converted = convertFormValues(values)
    if (!converted.ok) return
    try {
      const result =
        target.mode === 'create'
          ? await window.api.product.create(converted.input)
          : await window.api.product.update({ ...converted.input, id: target.record.id })
      if (result.ok) {
        onSaved(result.data, successMessage(target))
        return
      }
      const fieldErrors = serverFieldErrors(result.fieldErrors)
      for (const [name, message] of Object.entries(fieldErrors)) {
        setError(name as ProductFormField, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Ürün kaydedilemedi. Tekrar deneyin.')
    }
  })

  const text = (
    name: ProductFormField,
    label: string,
    options: {
      required?: boolean
      help?: string
      autoFocus?: boolean
      maxLength?: number
      money?: boolean
    } = {}
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`product-${field.name}`}
          label={label}
          required={options.required ?? false}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message ?? options.help}
        >
          <Input
            {...field}
            id={`product-${field.name}`}
            value={String(field.value)}
            autoFocus={options.autoFocus ?? false}
            maxLength={options.maxLength ?? 120}
            {...(options.money
              ? { suffix: '₺', inputMode: 'decimal' as const, className: 'mht-money-input' }
              : {})}
          />
        </Form.Item>
      )}
    />
  )

  return (
    <Form
      layout="vertical"
      noValidate
      onFinish={() => {
        void submit()
      }}
      onKeyDown={(e) => {
        // Ctrl+S kaydeder; Esc pencere tarafından kapatılır.
        if (e.ctrlKey && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void submit()
        }
      }}
    >
      {formError ? (
        <Alert type="error" showIcon title={formError} style={{ marginBottom: 16 }} />
      ) : null}
      <div className="mht-form-grid">
        {text('code', 'Stok kodu', { help: codeHint(target), maxLength: 20 })}
        {text('barcode', 'Barkod', { maxLength: 32 })}
      </div>
      {text('name', 'Ürün adı', { required: true, autoFocus: true })}
      <div className="mht-form-grid">
        <Controller
          name="unit"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`product-${field.name}`}
              label="Birim"
              required
              validateStatus={errors.unit ? 'error' : undefined}
              help={errors.unit?.message}
            >
              <Select
                {...field}
                id={`product-${field.name}`}
                options={unitOptions(defaultValues.unit)}
              />
            </Form.Item>
          )}
        />
        <Controller
          name="vatRate"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`product-${field.name}`}
              label="KDV oranı"
              required
              validateStatus={errors.vatRate ? 'error' : undefined}
              help={errors.vatRate?.message}
            >
              <Select {...field} id={`product-${field.name}`} options={VAT_OPTIONS} />
            </Form.Item>
          )}
        />
        {text('purchasePrice', 'Alış fiyatı', { money: true })}
        {text('salePrice', 'Satış fiyatı', { money: true })}
        {text('criticalStockLevel', 'Kritik stok seviyesi', {
          maxLength: 9,
          help: 'Stok bu değerin altına düşünce listede uyarı görünür'
        })}
      </div>
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Kaydet ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}
