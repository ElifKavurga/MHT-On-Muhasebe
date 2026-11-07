import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useEffect, useState } from 'react'
import { Controller, type Resolver, useForm } from 'react-hook-form'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { SHORTCUTS } from '@renderer/shortcuts'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { CASH_ACCOUNT_TYPE_LABELS } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import {
  type AccountOptionsState,
  type CollectionPaymentKind,
  type CollectionPaymentValues,
  INITIAL_VALUES,
  amountLabel,
  convertValues,
  loadAccountOptions,
  modalTitle,
  serverFieldErrors,
  successNotice
} from './collection-payment-model'

export interface CollectionPaymentTarget {
  kind: CollectionPaymentKind
  party: AccountPartyRecord
}

interface CollectionPaymentModalProps {
  /** `null` ise pencere kapalıdır. */
  target: CollectionPaymentTarget | null
  onClose: () => void
  /** Kayıt başarılı olunca çağrılır; sayfa listeyi yeniler ve bildirimi gösterir. */
  onSaved: (notice: string) => void
}

/** Cariden tahsilat alma ve cariye ödeme yapma penceresi. Cari önceden seçilidir. */
export function CollectionPaymentModal({
  target,
  onClose,
  onSaved
}: CollectionPaymentModalProps): React.JSX.Element {
  return (
    <Modal
      open={target !== null}
      title={target ? modalTitle(target.kind, target.party.name) : ''}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
      mask={{ closable: false }}
      width={520}
    >
      {target ? (
        <CollectionPaymentForm
          key={`${target.kind}-${String(target.party.id)}`}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

interface FormProps {
  target: CollectionPaymentTarget
  onClose: () => void
  onSaved: (notice: string) => void
}

function CollectionPaymentForm({ target, onClose, onSaved }: FormProps): React.JSX.Element {
  const { kind, party } = target
  const [accounts, setAccounts] = useState<AccountOptionsState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)

  const resolver: Resolver<CollectionPaymentValues> = (values) => {
    const result = convertValues(party.id, values)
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
  } = useForm<CollectionPaymentValues>({ resolver, defaultValues: INITIAL_VALUES })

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
    const converted = convertValues(party.id, values)
    if (!converted.ok) return
    try {
      const result =
        kind === 'COLLECTION'
          ? await window.api.cashMovement.createCollection(converted.input)
          : await window.api.cashMovement.createPayment(converted.input)
      if (result.ok) {
        onSaved(successNotice(kind))
        return
      }
      for (const [name, message] of Object.entries(serverFieldErrors(result.fieldErrors))) {
        setError(name as keyof CollectionPaymentValues, { message })
      }
      setFormError(result.message)
    } catch {
      setFormError('Hareket kaydedilemedi. Tekrar deneyin.')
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
        <Input value={party.name} readOnly aria-label="Cari" />
      </Form.Item>
      <Controller
        name="cashAccountId"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`party-payment-${field.name}`}
            label="Kasa/banka hesabı"
            required
            validateStatus={errors.cashAccountId ? 'error' : undefined}
            help={errors.cashAccountId?.message}
          >
            <Select
              {...field}
              id={`party-payment-${field.name}`}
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
            htmlFor={`party-payment-${field.name}`}
            label={amountLabel(kind)}
            required
            validateStatus={errors.amount ? 'error' : undefined}
            help={errors.amount?.message}
          >
            <Input
              {...field}
              id={`party-payment-${field.name}`}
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
            htmlFor={`party-payment-${field.name}`}
            label="Açıklama"
            validateStatus={errors.description ? 'error' : undefined}
            help={errors.description?.message}
          >
            <Input {...field} id={`party-payment-${field.name}`} maxLength={300} />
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
