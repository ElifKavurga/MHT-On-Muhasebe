import {
  Alert,
  Button,
  Dropdown,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import {
  Controller,
  type Control,
  type FieldErrors,
  type Resolver,
  useForm,
  useWatch
} from 'react-hook-form'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { TableSurface } from '@renderer/components/TableSurface'
import { SHORTCUTS } from '@renderer/shortcuts'
import { MONEY_COLUMN, tableScroll } from '@renderer/utils/table'
import {
  CHEQUE_KIND_LABELS,
  CHEQUE_STATUS_LABELS,
  type ChequeStatus
} from '@shared/constants/cheque'
import type { ChequeRecord } from '@shared/schemas/cheque'
import type { AccountPartyRecord } from '@shared/types/account-party'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  type ChequeFilters,
  type ChequeValues,
  type DirectionFilter,
  type DuePeriod,
  type ListState,
  type StatusFilter,
  DEFAULT_FILTERS,
  DIRECTION_OPTIONS,
  DUE_OPTIONS,
  STATUS_OPTIONS,
  TRANSITION_ACTIONS,
  availableTransitions,
  convertValues,
  initialValues,
  isOverdue,
  kindDirectionText,
  loadCheques,
  serverFieldErrors
} from './cheques/cheques-model'
import { todayInTurkey } from './reports/reports-model'
import { ChequeTransitionModal, type TransitionTarget } from './cheques/ChequeTransitionModal'

const STATUS_TAG_COLOR: Partial<Record<ChequeStatus, string>> = {
  COLLECTED: 'success',
  PAID: 'success',
  BOUNCED: 'error'
}

/**
 * Çek/senet (FR-37): alınan ve verilen çek/senet kaydı, vade ve durum süzgeci. Durum renk + metinle
 * gösterilir; vadesi geçmiş açık kayıt ayrıca "Vadesi geçti" etiketi taşır. Tahsil/ciro/karşılıksız
 * işlemleri S7-A4.3'tedir.
 */
export function ChequesPage(): React.JSX.Element {
  const [filters, setFilters] = useState<ChequeFilters>(DEFAULT_FILTERS)
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [transition, setTransition] = useState<TransitionTarget | null>(null)

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setReloadKey((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadCheques(window.api.cheque, filters).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [filters, reloadKey])

  const today = todayInTurkey()
  const change = (patch: Partial<ChequeFilters>): void => {
    setState({ status: 'loading' })
    setFilters((f) => ({ ...f, ...patch }))
  }

  const columns: ColumnsType<ChequeRecord> = [
    { title: 'Vade', dataIndex: 'dueDate', width: 105, render: (v: string) => formatDate(v) },
    { title: 'Tür', key: 'kind', width: 120, render: (_, c) => kindDirectionText(c) },
    { title: 'Numara', dataIndex: 'documentNumber', width: 120, ellipsis: true },
    { title: 'Cari', dataIndex: 'partyName', width: 200, ellipsis: true },
    {
      title: 'Banka',
      dataIndex: 'bankName',
      width: 150,
      ellipsis: true,
      render: (v: string | null) => v ?? '–'
    },
    { title: 'Tutar', dataIndex: 'amount', ...MONEY_COLUMN, render: (v: number) => formatTL(v) },
    {
      title: 'Durum',
      dataIndex: 'status',
      width: 190,
      render: (v: ChequeStatus, c) => (
        <Space size={4}>
          <Tag color={STATUS_TAG_COLOR[v] ?? 'default'}>{CHEQUE_STATUS_LABELS[v]}</Tag>
          {isOverdue(c, today) ? <Tag color="warning">Vadesi geçti</Tag> : null}
        </Space>
      )
    },
    {
      title: 'İşlem',
      key: 'actions',
      width: 110,
      render: (_, c) => {
        const options = availableTransitions(c)
        if (options.length === 0) return '–'
        return (
          <Dropdown
            trigger={['click']}
            autoFocus
            menu={{
              items: options.map((to) => ({
                key: to,
                label: TRANSITION_ACTIONS[to],
                danger: to === 'BOUNCED' || to === 'CANCELLED'
              })),
              onClick: ({ key }) => {
                setTransition({ cheque: c, to: key as TransitionTarget['to'] })
              }
            }}
          >
            <Button size="small" aria-label={`${c.documentNumber} için işlem seç`}>
              İşlem
            </Button>
          </Dropdown>
        )
      }
    },
    {
      title: 'Açıklama',
      dataIndex: 'description',
      width: 200,
      ellipsis: true,
      render: (v: string | null) => v ?? '–'
    }
  ]

  return (
    <TableSurface>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Çek/senet
        </Typography.Title>
        <AppTableCard>
          <section aria-label="Çek/senet süzgeci" className="mht-list-toolbar">
            <Select<DirectionFilter>
              aria-label="Yön"
              style={{ width: 170 }}
              value={filters.direction}
              options={DIRECTION_OPTIONS}
              onChange={(direction) => {
                change({ direction })
              }}
            />
            <Select<StatusFilter>
              aria-label="Durum"
              style={{ width: 160 }}
              value={filters.status}
              options={STATUS_OPTIONS}
              onChange={(status) => {
                change({ status })
              }}
            />
            <Select<DuePeriod>
              aria-label="Vade"
              style={{ width: 190 }}
              value={filters.due}
              options={DUE_OPTIONS}
              onChange={(due) => {
                change({ due })
              }}
            />
            {state.status === 'ready' ? (
              <Typography.Text type="secondary">
                {String(state.data.items.length)} kayıt · toplam {formatTL(state.data.total)}
              </Typography.Text>
            ) : null}
            <div style={{ flex: 1 }} />
            <Button
              type="primary"
              onClick={() => {
                setFormOpen(true)
              }}
            >
              Çek/senet ekle
            </Button>
          </section>
          {notice ? (
            <Alert
              type="success"
              showIcon
              closable={{
                onClose: () => {
                  setNotice(null)
                }
              }}
              title={notice}
              style={{ margin: '0 12px 12px' }}
            />
          ) : null}
          {state.status === 'loading' ? (
            <LoadingState message="Çek/senet kayıtları yükleniyor" />
          ) : state.status === 'error' ? (
            <ErrorState message={state.message} hint="Tekrar deneyin" onRetry={reload} />
          ) : state.status === 'empty' ? (
            <EmptyState
              title={state.hasFilters ? 'Süzgece uyan kayıt yok' : 'Henüz çek veya senet yok'}
              description={
                state.hasFilters
                  ? 'Süzgeci değiştirin veya temizleyin'
                  : 'Alınan veya verilen çek/senet eklemek için üstteki düğmeyi kullanın'
              }
            />
          ) : (
            <Table<ChequeRecord>
              size="small"
              rowKey="id"
              pagination={false}
              columns={columns}
              scroll={tableScroll(columns)}
              dataSource={state.data.items}
            />
          )}
        </AppTableCard>
      </Space>
      <ChequeTransitionModal
        target={transition}
        onClose={() => {
          setTransition(null)
        }}
        onSaved={(text) => {
          setTransition(null)
          setNotice(text)
          reload()
        }}
      />
      <Modal
        open={formOpen}
        title="Çek/senet ekle"
        footer={null}
        destroyOnHidden
        mask={{ closable: false }}
        width={560}
        onCancel={() => {
          setFormOpen(false)
        }}
      >
        <ChequeForm
          onClose={() => {
            setFormOpen(false)
          }}
          onSaved={() => {
            setFormOpen(false)
            setNotice('Çek/senet kaydedildi')
            reload()
          }}
        />
      </Modal>
    </TableSurface>
  )
}

type PartiesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; parties: AccountPartyRecord[] }

function ChequeForm({
  onClose,
  onSaved
}: {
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
  } = useForm<ChequeValues>({ resolver, defaultValues: initialValues() })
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
