import { Alert, Button, Form, Input, Modal, Select, Space, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  type AccountOptionsState,
  loadAccountOptions
} from '@renderer/components/customers/collection-payment-model'
import { SHORTCUTS } from '@renderer/shortcuts'
import type { ChequeRecord } from '@shared/schemas/cheque'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { CASH_ACCOUNT_TYPE_LABELS } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  type ChequeTransition,
  type TransitionField,
  type TransitionValues,
  TRANSITION_ACTIONS,
  convertTransition,
  initialTransition,
  kindDirectionText,
  transitionEffect,
  transitionNotice
} from './cheques-model'

export interface TransitionTarget {
  cheque: ChequeRecord
  to: ChequeTransition
}

interface Props {
  /** `null` ise pencere kapalıdır. */
  target: TransitionTarget | null
  onClose: () => void
  onSaved: (notice: string) => void
}

/** Çek/senet durum işlemi: tahsil, ciro, ödeme, karşılıksız, iptal. Etkisi pencerede yazılıdır. */
export function ChequeTransitionModal({ target, onClose, onSaved }: Props): React.JSX.Element {
  return (
    <Modal
      open={target !== null}
      title={target ? `${TRANSITION_ACTIONS[target.to]}: ${target.cheque.documentNumber}` : ''}
      footer={null}
      destroyOnHidden
      mask={{ closable: false }}
      width={520}
      onCancel={onClose}
    >
      {target ? (
        <TransitionForm
          key={`${String(target.cheque.id)}-${target.to}`}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

type PartiesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; parties: AccountPartyRecord[] }

function TransitionForm({
  target,
  onClose,
  onSaved
}: {
  target: TransitionTarget
  onClose: () => void
  onSaved: (notice: string) => void
}): React.JSX.Element {
  const { cheque, to } = target
  const needsAccount = to === 'COLLECTED' || to === 'PAID'
  const needsParty = to === 'ENDORSED'
  const [values, setValues] = useState<TransitionValues>(initialTransition())
  const [errors, setErrors] = useState<Partial<Record<TransitionField, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [accounts, setAccounts] = useState<AccountOptionsState>(
    needsAccount ? { status: 'loading' } : { status: 'empty' }
  )
  const [parties, setParties] = useState<PartiesState>(
    needsParty ? { status: 'loading' } : { status: 'ready', parties: [] }
  )
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    if (needsAccount) {
      void loadAccountOptions(window.api.cashAccount).then((next) => {
        if (!cancelled) setAccounts(next)
      })
    }
    if (needsParty) {
      window.api.accountParty
        .list({ isActive: true, page: 1, pageSize: 200 })
        .then((r) => {
          if (cancelled) return
          setParties(
            r.ok
              ? {
                  status: 'ready',
                  parties: r.data.items.filter((p) => p.id !== cheque.accountPartyId)
                }
              : { status: 'error', message: r.message }
          )
        })
        .catch(() => {
          if (!cancelled) setParties({ status: 'error', message: 'Cariler yüklenemedi' })
        })
    }
    return () => {
      cancelled = true
    }
  }, [needsAccount, needsParty, cheque.accountPartyId, reloadKey])

  const submit = async (): Promise<void> => {
    setFormError(null)
    const converted = convertTransition(cheque.id, to, values)
    if (!converted.ok) {
      setErrors(converted.fieldErrors)
      return
    }
    setErrors({})
    setSaving(true)
    try {
      const result = await window.api.cheque.transition(converted.input)
      if (result.ok) {
        onSaved(transitionNotice(to))
        return
      }
      const server: Partial<Record<TransitionField, string>> = {}
      for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (key in values && messages[0] !== undefined) server[key as TransitionField] = messages[0]
      }
      setErrors(server)
      setFormError(result.message)
    } catch {
      setFormError('İşlem kaydedilemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
    }
  }

  const retry = (): void => {
    setAccounts(needsAccount ? { status: 'loading' } : { status: 'empty' })
    setParties(needsParty ? { status: 'loading' } : { status: 'ready', parties: [] })
    setReloadKey((n) => n + 1)
  }

  if (accounts.status === 'loading' && needsAccount)
    return <LoadingState message="Hesaplar yükleniyor" />
  if (parties.status === 'loading') return <LoadingState message="Cariler yükleniyor" />
  if (needsAccount && accounts.status === 'error') {
    return <ErrorState message={accounts.message} hint="Yeniden deneyin" onRetry={retry} />
  }
  if (parties.status === 'error') {
    return <ErrorState message={parties.message} hint="Yeniden deneyin" onRetry={retry} />
  }
  if (needsAccount && accounts.status === 'empty') {
    return (
      <EmptyState
        title="Aktif kasa veya banka hesabı yok"
        description="Önce Kasa/banka sayfasından bir hesap ekleyin"
      />
    )
  }
  if (needsParty && parties.parties.length === 0) {
    return (
      <EmptyState
        title="Ciro edilecek başka cari yok"
        description="Önce Cariler sayfasından bir cari ekleyin"
      />
    )
  }

  const accountOptions =
    accounts.status === 'ready'
      ? accounts.accounts.map((a) => ({
          value: a.id,
          label: `${a.name} (${CASH_ACCOUNT_TYPE_LABELS[a.type]}, ${formatTL(a.balance)})`
        }))
      : []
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
      <Typography.Paragraph>
        {kindDirectionText(cheque)} {cheque.documentNumber} · {cheque.partyName} ·{' '}
        {formatTL(cheque.amount)} · vade {formatDate(cheque.dueDate)}
      </Typography.Paragraph>
      <Alert
        type="info"
        showIcon
        title={transitionEffect(cheque, to)}
        style={{ marginBottom: 16 }}
      />
      {needsAccount ? (
        <Form.Item
          htmlFor="cheque-transition-account"
          label="Kasa/banka hesabı"
          required
          validateStatus={errors.cashAccountId ? 'error' : undefined}
          help={errors.cashAccountId}
        >
          <Select
            id="cheque-transition-account"
            autoFocus
            placeholder="Hesap seçin"
            options={accountOptions}
            value={values.cashAccountId}
            showSearch={{ optionFilterProp: 'label' }}
            onChange={(cashAccountId) => {
              setValues((v) => ({ ...v, cashAccountId }))
            }}
          />
        </Form.Item>
      ) : null}
      {needsParty ? (
        <Form.Item
          htmlFor="cheque-transition-party"
          label="Ciro edilen cari"
          required
          validateStatus={errors.endorsedPartyId ? 'error' : undefined}
          help={errors.endorsedPartyId}
        >
          <Select
            id="cheque-transition-party"
            autoFocus
            placeholder="Cari seçin"
            options={partyOptions}
            value={values.endorsedPartyId}
            showSearch={{ optionFilterProp: 'label' }}
            onChange={(endorsedPartyId) => {
              setValues((v) => ({ ...v, endorsedPartyId }))
            }}
          />
        </Form.Item>
      ) : null}
      <Form.Item
        htmlFor="cheque-transition-date"
        label="İşlem tarihi"
        required
        validateStatus={errors.date ? 'error' : undefined}
        help={errors.date}
      >
        <Input
          id="cheque-transition-date"
          maxLength={10}
          placeholder="GG.AA.YYYY"
          value={values.date}
          onChange={(e) => {
            setValues((v) => ({ ...v, date: e.target.value }))
          }}
        />
      </Form.Item>
      <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onClose}>Vazgeç ({SHORTCUTS.close})</Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={saving}
          danger={to === 'BOUNCED' || to === 'CANCELLED'}
        >
          {TRANSITION_ACTIONS[to]} ({SHORTCUTS.save})
        </Button>
      </Space>
    </Form>
  )
}
