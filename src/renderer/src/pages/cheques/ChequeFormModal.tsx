import { Alert, Button, Form, Input, Modal, Select, Space } from 'antd'
import { useEffect, useState } from 'react'
import {
  Controller,
  type Control,
  type FieldErrors,
  type Resolver,
  useForm,
  useWatch
} from 'react-hook-form'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { SHORTCUTS } from '@renderer/shortcuts'
import { CHEQUE_KIND_LABELS } from '@shared/constants/cheque'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { type ChequeValues, convertValues, initialValues, serverFieldErrors } from './cheques-model'

interface ChequeFormModalProps {
  open: boolean
  onClose: () => void
  onSaved: () => void
  /** Cariden açılınca cari ve yön önceden seçili gelir. */
  defaults?: Partial<ChequeValues>
}

/** Çek/senet ekleme penceresi (Çek/senet sayfası ve cari detayı ortak kullanır). */
export function ChequeFormModal({
  open,
  onClose,
  onSaved,
  defaults = {}
}: ChequeFormModalProps): React.JSX.Element {
  return (
    <Modal
      open={open}
      title="Çek/senet ekle"
      footer={null}
      destroyOnHidden
      mask={{ closable: false }}
      width={560}
      onCancel={onClose}
    >
      <ChequeForm defaults={defaults} onClose={onClose} onSaved={onSaved} />
    </Modal>
  )
}

type PartiesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; parties: AccountPartyRecord[] }

function ChequeForm({
  defaults,
  onClose,
  onSaved
}: {
  defaults: Partial<ChequeValues>
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const [parties, setParties] = useState<PartiesState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const resolver: Resolver<ChequeValues> = (values) => {
    const result = convertValues(values)
    if (result.ok) return { values, errors: {} }
    const errors = Object.fromEntries(
      Object.entries(result.fieldErrors).map(([name, text]) => [
        name,
        { type: 'validation', message: text }
      ])
    )
    return { values: {}, errors }
  }
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors }
  } = useForm<ChequeValues>({ resolver, defaultValues: { ...initialValues(), ...defaults } })
  const kind = useWatch({ control, name: 'kind' })

  useEffect(() => {
    let cancelled = false
    window.api.accountParty
      .list({ isActive: true, page: 1, pageSize: 200 })
      .then((r) => {
        if (cancelled) return
        setParties(
          r.ok
            ? { status: 'ready', parties: r.data.items }
            : { status: 'error', message: r.message }
        )
      })
      .catch(() => {
        if (!cancelled) setParties({ status: 'error', message: 'Cariler yüklenemedi' })
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const converted = convertValues(values)
    if (!converted.ok) return
    setSaving(true)
    try {
      const result = await window.api.cheque.create(converted.input)
      if (result.ok) {
        onSaved()
        return
      }
      for (const [name, text] of Object.entries(serverFieldErrors(result.fieldErrors))) {
        setError(name as keyof ChequeValues, { message: text })
      }
      setFormError(result.message)
    } catch {
      setFormError('Çek/senet kaydedilemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
    }
  })

  if (parties.status === 'loading') return <LoadingState message="Cariler yükleniyor" />
  if (parties.status === 'error') {
    return (
      <ErrorState
        message={parties.message}
        hint="Yeniden deneyin"
        onRetry={() => {
          setParties({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }
  if (parties.parties.length === 0) {
    return (
      <EmptyState title="Aktif cari yok" description="Önce Cariler sayfasından bir cari ekleyin" />
    )
  }
  const partyOptions = parties.parties.map((p) => ({ value: p.id, label: p.name }))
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
      <Space size="middle" style={{ display: 'flex' }} align="start">
        <Controller
          name="direction"
          control={control}
          render={({ field }) => (
            <Form.Item htmlFor={`cheque-${field.name}`} label="Yön" required style={{ width: 240 }}>
              <Select
                {...field}
                id={`cheque-${field.name}`}
                autoFocus
                options={[
                  { value: 'RECEIVED', label: 'Alınan' },
                  { value: 'ISSUED', label: 'Verilen' }
                ]}
              />
            </Form.Item>
          )}
        />
        <Controller
          name="kind"
          control={control}
          render={({ field }) => (
            <Form.Item htmlFor={`cheque-${field.name}`} label="Tür" required style={{ width: 240 }}>
              <Select
                {...field}
                id={`cheque-${field.name}`}
                options={[
                  { value: 'CHEQUE', label: CHEQUE_KIND_LABELS.CHEQUE },
                  { value: 'NOTE', label: CHEQUE_KIND_LABELS.NOTE }
                ]}
              />
            </Form.Item>
          )}
        />
      </Space>
      <Controller
        name="accountPartyId"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`cheque-${field.name}`}
            label="Cari"
            required
            validateStatus={errors.accountPartyId ? 'error' : undefined}
            help={errors.accountPartyId?.message}
          >
            <Select
              {...field}
              id={`cheque-${field.name}`}
              placeholder="Cari seçin"
              options={partyOptions}
              showSearch={{ optionFilterProp: 'label' }}
            />
          </Form.Item>
        )}
      />
      <TextField
        control={control}
        errors={errors}
        name="documentNumber"
        label="Numara"
        maxLength={40}
        required={true}
      />
      {kind === 'CHEQUE' ? (
        <Space size="middle" style={{ display: 'flex' }} align="start">
          <div style={{ width: 240 }}>
            <TextField
              control={control}
              errors={errors}
              name="bankName"
              label="Banka"
              maxLength={80}
            />
          </div>
          <div style={{ width: 240 }}>
            <TextField
              control={control}
              errors={errors}
              name="bankBranch"
              label="Şube"
              maxLength={80}
            />
          </div>
        </Space>
      ) : null}
      <Controller
        name="amount"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`cheque-${field.name}`}
            label="Tutar"
            required
            validateStatus={errors.amount ? 'error' : undefined}
            help={errors.amount?.message}
          >
            <Input
              {...field}
              id={`cheque-${field.name}`}
              suffix="₺"
              inputMode="decimal"
              maxLength={20}
              className="mht-money-input"
            />
          </Form.Item>
        )}
      />
      <Space size="middle" style={{ display: 'flex' }} align="start">
        <div style={{ width: 240 }}>
          <TextField
            control={control}
            errors={errors}
            name="issueDate"
            label="Düzenleme tarihi"
            maxLength={10}
            placeholder="GG.AA.YYYY"
            required={true}
          />
        </div>
        <div style={{ width: 240 }}>
          <TextField
            control={control}
            errors={errors}
            name="dueDate"
            label="Vade tarihi"
            maxLength={10}
            placeholder="GG.AA.YYYY"
            required={true}
          />
        </div>
      </Space>
      <TextField
        control={control}
        errors={errors}
        name="description"
        label="Açıklama"
        maxLength={300}
      />
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button type="primary" htmlType="submit" loading={saving}>
          Kaydet ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}

interface TextFieldProps {
  control: Control<ChequeValues>
  errors: FieldErrors<ChequeValues>
  name: 'documentNumber' | 'bankName' | 'bankBranch' | 'issueDate' | 'dueDate' | 'description'
  label: string
  maxLength: number
  placeholder?: string
  required?: boolean
}

function TextField({
  control,
  errors,
  name,
  label,
  maxLength,
  placeholder,
  required
}: TextFieldProps): React.JSX.Element {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Form.Item
          htmlFor={`cheque-${field.name}`}
          label={label}
          required={required}
          validateStatus={errors[name] ? 'error' : undefined}
          help={errors[name]?.message}
        >
          <Input
            {...field}
            id={`cheque-${field.name}`}
            maxLength={maxLength}
            placeholder={placeholder}
          />
        </Form.Item>
      )}
    />
  )
}
