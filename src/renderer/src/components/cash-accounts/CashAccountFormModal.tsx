import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useState } from 'react'
import { Controller, type Resolver, useForm, useWatch } from 'react-hook-form'
import { SHORTCUTS } from '@renderer/shortcuts'
import { TYPE_FILTER_OPTIONS } from '@renderer/pages/cash-accounts/cash-accounts-list-model'
import type { CashAccountRecord } from '@shared/types/cash-account'
import {
  type CashAccountFormField,
  type CashAccountFormMode,
  type CashAccountFormValues,
  codeHint,
  convertFormValues,
  formTitle,
  OPENING_BALANCE_HINT,
  serverFieldErrors,
  showsBankFields,
  successMessage,
  toFormValues
} from './cash-account-form-model'

interface CashAccountFormModalProps {
  /** `null` ise modal kapalıdır. */
  target: CashAccountFormMode | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (record: CashAccountRecord, notice: string) => void
}

const TYPE_OPTIONS = TYPE_FILTER_OPTIONS.filter((o) => o.value !== 'all').map((o) => ({ ...o }))

/** Form değerlerini dönüştürüp şemayla doğrular; hatalar alan altında Türkçe gösterilir. */
const resolver: Resolver<CashAccountFormValues> = (values) => {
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

/** Hesap ekleme ve düzenleme penceresi. Bakiye alanı yoktur; bakiye hareketlerden oluşur. */
export function CashAccountFormModal({
  target,
  onClose,
  onSaved
}: CashAccountFormModalProps): React.JSX.Element {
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
        <CashAccountForm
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

interface CashAccountFormProps {
  target: CashAccountFormMode
  onClose: () => void
  onSaved: (record: CashAccountRecord, notice: string) => void
}

function CashAccountForm({ target, onClose, onSaved }: CashAccountFormProps): React.JSX.Element {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<CashAccountFormValues>({ resolver, defaultValues: toFormValues(target) })

  // Banka alanları yalnızca banka ve POS için gösterilir; nakit kasada gizlenir ve boş gönderilir.
  const bankFieldsVisible = showsBankFields(useWatch({ control, name: 'type' }))

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const converted = convertFormValues(values)
    if (!converted.ok) return
    try {
      const { openingBalance, ...fields } = converted.input
      const result =
        target.mode === 'create'
          ? await window.api.cashAccount.create({ ...fields, openingBalance })
          : await window.api.cashAccount.update({ ...fields, id: target.record.id })
      if (result.ok) {
        onSaved(result.data, successMessage(target))
        return
      }
      const fieldErrors = serverFieldErrors(result.fieldErrors)
      for (const [name, message] of Object.entries(fieldErrors)) {
        setError(name as CashAccountFormField, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Hesap kaydedilemedi. Tekrar deneyin.')
    }
  })

  const text = (
    name: CashAccountFormField,
    label: string,
    options: {
      required?: boolean
      help?: string
      autoFocus?: boolean
      maxLength?: number
    } = {}
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`cash-account-${field.name}`}
          label={label}
          required={options.required ?? false}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message ?? options.help}
        >
          <Input
            {...field}
            id={`cash-account-${field.name}`}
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
        {text('code', 'Hesap kodu', { help: codeHint(target), maxLength: 20 })}
        <Controller
          name="type"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`cash-account-${field.name}`}
              label="Hesap türü"
              required
              validateStatus={errors.type ? 'error' : undefined}
              help={errors.type?.message}
            >
              <Select {...field} id={`cash-account-${field.name}`} options={TYPE_OPTIONS} />
            </Form.Item>
          )}
        />
      </div>
      {text('name', 'Hesap adı', { required: true, autoFocus: true })}
      {bankFieldsVisible ? (
        <>
          {text('bankName', 'Banka adı', { maxLength: 80 })}
          <div className="mht-form-grid">
            {text('iban', 'IBAN', { maxLength: 40, help: 'TR ile başlayan 26 karakter' })}
            {text('accountNumber', 'Hesap no', { maxLength: 34 })}
          </div>
        </>
      ) : null}
      {target.mode === 'create' ? (
        <Controller
          name="openingBalance"
          control={control}
          render={({ field }) => (
            <Form.Item
              htmlFor={`cash-account-${field.name}`}
              label="Açılış bakiyesi"
              validateStatus={errors.openingBalance ? 'error' : undefined}
              help={errors.openingBalance?.message ?? OPENING_BALANCE_HINT}
            >
              <Input
                {...field}
                id={`cash-account-${field.name}`}
                suffix="₺"
                inputMode="decimal"
                className="mht-money-input"
              />
            </Form.Item>
          )}
        />
      ) : null}
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Kaydet ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}
