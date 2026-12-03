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
import { CASH_ACCOUNT_TYPE_LABELS } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import {
  type CashTransferField,
  type CashTransferValues,
  TRANSFER_FAILED_MESSAGE,
  TRANSFER_SUCCESS_MESSAGE,
  convertTransferValues,
  initialTransferValues,
  transferServerErrors
} from './cash-transfer-model'

interface CashTransferModalProps {
  open: boolean
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (notice: string) => void
}

/** Virman penceresi: iki kasa/banka hesabı arasında para aktarımı. Cari etkilenmez. */
export function CashTransferModal({
  open,
  onClose,
  onSaved
}: CashTransferModalProps): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="Virman: hesaplar arası aktarım"
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={520}
    >
      {open ? <CashTransferForm onClose={onClose} onSaved={onSaved} /> : null}
    </Modal>
  )
}

const resolver: Resolver<CashTransferValues> = (values) => {
  const result = convertTransferValues(values)
  if (result.ok) return { values, errors: {} }
  const errors = Object.fromEntries(
    Object.entries(result.fieldErrors).map(([name, message]) => [
      name,
      { type: 'validation', message }
    ])
  )
  return { values: {}, errors }
}

function CashTransferForm({
  onClose,
  onSaved
}: Omit<CashTransferModalProps, 'open'>): React.JSX.Element {
  const [accounts, setAccounts] = useState<AccountOptionsState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting }
  } = useForm<CashTransferValues>({ resolver, defaultValues: initialTransferValues() })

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
    const converted = convertTransferValues(values)
    if (!converted.ok) return
    try {
      const result = await window.api.cashMovement.transfer(converted.input)
      if (result.ok) {
        onSaved(TRANSFER_SUCCESS_MESSAGE)
        return
      }
      for (const [name, message] of Object.entries(transferServerErrors(result.fieldErrors))) {
        setError(name as CashTransferField, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError(TRANSFER_FAILED_MESSAGE)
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
  if (accounts.status === 'empty' || accounts.accounts.length < 2) {
    return (
      <EmptyState
        title="Virman için en az iki aktif hesap gerekir"
        description="Önce Kasa/banka sayfasından ikinci bir hesap ekleyin"
      />
    )
  }

  const options = accounts.accounts.map((a) => ({
    value: a.id,
    label: `${a.name} (${CASH_ACCOUNT_TYPE_LABELS[a.type]}, ${formatTL(a.balance)})`
  }))

  const accountSelect = (
    name: 'fromAccountId' | 'toAccountId',
    label: string,
    autoFocus = false
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`cash-transfer-${field.name}`}
          label={label}
          required
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          <Select
            {...field}
            id={`cash-transfer-${field.name}`}
            autoFocus={autoFocus}
            placeholder="Hesap seçin"
            options={options}
            showSearch={{ optionFilterProp: 'label' }}
          />
        </Form.Item>
      )}
    />
  )

  const textInput = (
    name: 'amount' | 'date' | 'description',
    label: string,
    props: React.ComponentProps<typeof Input>,
    required = true
  ): React.JSX.Element => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`cash-transfer-${field.name}`}
          label={label}
          required={required}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          <Input {...field} id={`cash-transfer-${field.name}`} {...props} />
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
      {accountSelect('fromAccountId', 'Kaynak hesap (para çıkar)', true)}
      {accountSelect('toAccountId', 'Hedef hesap (para girer)')}
      {textInput('amount', 'Tutar', {
        suffix: '₺',
        inputMode: 'decimal',
        maxLength: 20,
        className: 'mht-money-input'
      })}
      {textInput('date', 'Tarih', { maxLength: 10, placeholder: 'GG.AA.YYYY' })}
      {textInput('description', 'Açıklama', { maxLength: 300 }, false)}
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Kaydet ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}
