import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useEffect, useState } from 'react'
import { Controller, type Resolver, useForm } from 'react-hook-form'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  type AccountOptionsState,
  loadAccountOptions
} from '@renderer/components/customers/collection-payment-model'
import { SHORTCUTS } from '@renderer/shortcuts'
import type { InvoiceDetail } from '@shared/schemas/invoice'
import { CASH_ACCOUNT_TYPE_LABELS } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import {
  type PaymentFormValues,
  amountLabel,
  convertValues,
  formTitle,
  initialValues,
  serverFieldErrors,
  successNotice
} from './invoice-payment-model'

interface InvoicePaymentFormModalProps {
  /** `null` ise pencere kapalıdır. Faturanın kalan tutarı dolu olmalıdır. */
  invoice: InvoiceDetail | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; üst bileşen faturayı ve ödemeleri yeniler. */
  onSaved: (notice: string) => void
}

/** Faturaya doğrudan tahsilat veya ödeme girişi. Tutar varsayılan olarak kalan bakiyedir. */
export function InvoicePaymentFormModal({
  invoice,
  onClose,
  onSaved
}: InvoicePaymentFormModalProps): React.JSX.Element {
  return (
    <Modal
      open={invoice !== null}
      title={invoice ? formTitle(invoice.type, invoice.invoiceNumber) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={520}
    >
      {invoice ? (
        <PaymentForm
          key={`${String(invoice.id)}-${String(invoice.remainingAmount)}`}
          invoice={invoice}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

interface FormProps {
  invoice: InvoiceDetail
  onClose: () => void
  onSaved: (notice: string) => void
}

function PaymentForm({ invoice, onClose, onSaved }: FormProps): React.JSX.Element {
  const remaining = invoice.remainingAmount ?? 0
  const [accounts, setAccounts] = useState<AccountOptionsState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)

  const resolver: Resolver<PaymentFormValues> = (values) => {
    const result = convertValues(invoice.id, remaining, values)
    if (result.ok) return { values, errors: {} }
    const errors = Object.fromEntries(
      Object.entries(result.fieldErrors).map(([name, message]) => [
        name,
        { type: 'validation', message }
      ])
    )
    return { values: {}, errors }
  }

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<PaymentFormValues>({ resolver, defaultValues: initialValues(remaining) })

  useEffect(() => {
    let cancelled = false
    void loadAccountOptions(window.api.cashAccount).then((next) => {
      if (!cancelled) setAccounts(next)
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const converted = convertValues(invoice.id, remaining, values)
    if (!converted.ok) return
    try {
      const result = await window.api.invoicePayment.create(converted.input)
      if (result.ok) {
        onSaved(successNotice(invoice.type))
        return
      }
      for (const [name, message] of Object.entries(serverFieldErrors(result.fieldErrors))) {
        setError(name as keyof PaymentFormValues, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Kayıt yapılamadı. Tekrar deneyin.')
    }
  })

  if (accounts.status === 'loading') return <LoadingState message="Hesaplar yükleniyor" />
  if (accounts.status === 'error') {
    return (
      <ErrorState
        message={accounts.message}
        hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
        onRetry={() => {
          setAccounts({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }
  if (accounts.status === 'empty') {
    return (
      <EmptyState
        title="Aktif kasa veya banka hesabı yok"
        description="Önce Kasa/banka sayfasından bir hesap ekleyin"
      />
    )
  }

  const options = accounts.accounts.map((a) => ({
    value: a.id,
    label: `${a.name} (${CASH_ACCOUNT_TYPE_LABELS[a.type]}, ${formatTL(a.balance)})`
  }))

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
      <Form.Item label="Cari">
        <Input value={invoice.accountPartyName} readOnly aria-label="Cari" />
      </Form.Item>
      <Form.Item label="Kalan bakiye">
        <Input value={formatTL(remaining)} readOnly aria-label="Kalan bakiye" />
      </Form.Item>
      <Controller
        name="cashAccountId"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`invoice-payment-${field.name}`}
            label="Kasa/banka hesabı"
            required
            validateStatus={errors.cashAccountId ? 'error' : undefined}
            help={errors.cashAccountId?.message}
          >
            <Select
              {...field}
              id={`invoice-payment-${field.name}`}
              autoFocus
              placeholder="Hesap seçin"
              options={options}
              showSearch={{ optionFilterProp: 'label' }}
            />
          </Form.Item>
        )}
      />
      <Controller
        name="amount"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`invoice-payment-${field.name}`}
            label={amountLabel(invoice.type)}
            required
            validateStatus={errors.amount ? 'error' : undefined}
            help={errors.amount?.message}
          >
            <Input
              {...field}
              id={`invoice-payment-${field.name}`}
              suffix="₺"
              inputMode="decimal"
              maxLength={20}
              className="mht-money-input"
            />
          </Form.Item>
        )}
      />
      <Controller
        name="description"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`invoice-payment-${field.name}`}
            label="Açıklama"
            validateStatus={errors.description ? 'error' : undefined}
            help={errors.description?.message}
          >
            <Input {...field} id={`invoice-payment-${field.name}`} maxLength={300} />
          </Form.Item>
        )}
      />
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Kaydet ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}
