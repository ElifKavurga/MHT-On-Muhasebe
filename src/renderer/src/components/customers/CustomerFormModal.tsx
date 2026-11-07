import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useState } from 'react'
import { Controller, type Resolver, useForm } from 'react-hook-form'
import { ACCOUNT_PARTY_TYPE_LABELS, type AccountPartyRecord } from '@shared/types/account-party'
import { SHORTCUTS } from '@renderer/shortcuts'
import {
  type CustomerFormField,
  type CustomerFormMode,
  type CustomerFormValues,
  codeHint,
  convertFormValues,
  formTitle,
  serverFieldErrors,
  successMessage,
  toFormValues
} from './customer-form-model'

interface CustomerFormModalProps {
  /** `null` ise modal kapalıdır. */
  target: CustomerFormMode | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (record: AccountPartyRecord, notice: string) => void
}

const TYPE_OPTIONS = Object.entries(ACCOUNT_PARTY_TYPE_LABELS).map(([value, label]) => ({
  value,
  label
}))

/** Form değerlerini dönüştürüp şemayla doğrular; hatalar alan altında Türkçe gösterilir. */
const resolver: Resolver<CustomerFormValues> = (values) => {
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

/** Cari ekleme ve düzenleme penceresi. Bakiye alanı yoktur; bakiyeler hareketlerden oluşur. */
export function CustomerFormModal({
  target,
  onClose,
  onSaved
}: CustomerFormModalProps): React.JSX.Element {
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
        <CustomerForm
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

interface CustomerFormProps {
  target: CustomerFormMode
  onClose: () => void
  onSaved: (record: AccountPartyRecord, notice: string) => void
}

function CustomerForm({ target, onClose, onSaved }: CustomerFormProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<CustomerFormValues>({
    resolver,
    defaultValues: toFormValues(target)
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const converted = convertFormValues(values)
    if (!converted.ok) return
    try {
      const result =
        target.mode === 'create'
          ? await window.api.accountParty.create(converted.input)
          : await window.api.accountParty.update({ ...converted.input, id: target.record.id })
      if (result.ok) {
        onSaved(result.data, successMessage(target))
        return
      }
      const fieldErrors = serverFieldErrors(result.fieldErrors)
      for (const [name, message] of Object.entries(fieldErrors)) {
        setError(name as CustomerFormField, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Cari kaydedilemedi. Tekrar deneyin.')
    }
  })

  const text = (
    name: CustomerFormField,
    label: string,
    options: { required?: boolean; help?: string; autoFocus?: boolean; maxLength?: number } = {}
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`customer-${field.name}`}
          label={label}
          required={options.required ?? false}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message ?? options.help}
        >
          <Input
            {...field}
            id={`customer-${field.name}`}
            autoFocus={options.autoFocus ?? false}
            maxLength={options.maxLength ?? 120}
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
        {text('code', 'Cari kodu', { help: codeHint(target), maxLength: 20 })}
        <Controller
          name="type"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`customer-${field.name}`}
              label="Cari türü"
              required
              validateStatus={errors.type ? 'error' : undefined}
              help={errors.type?.message}
            >
              <Select {...field} id={`customer-${field.name}`} options={TYPE_OPTIONS} />
            </Form.Item>
          )}
        />
      </div>
      {text('name', 'Ad', { required: true, autoFocus: true })}
      <div className="mht-form-grid">
        {text('taxOffice', 'Vergi dairesi', { maxLength: 80 })}
        {text('taxNumber', 'Vergi no / TC kimlik no', { maxLength: 11 })}
        {text('phone', 'Telefon', { maxLength: 30 })}
        {text('email', 'E-posta')}
      </div>
      {text('address', 'Adres', { maxLength: 300 })}
      <div className="mht-form-grid">
        {text('paymentTermDays', 'Vade günü', { maxLength: 3 })}
        <Controller
          name="creditLimit"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`customer-${field.name}`}
              label="Kredi limiti"
              validateStatus={errors.creditLimit ? 'error' : undefined}
              help={errors.creditLimit?.message}
            >
              <Input
                {...field}
                id={`customer-${field.name}`}
                suffix="₺"
                inputMode="decimal"
                className="mht-money-input"
              />
            </Form.Item>
          )}
        />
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
