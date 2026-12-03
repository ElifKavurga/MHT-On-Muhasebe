import { Alert, Button, Form, Input, Modal, Select, Space, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { Controller, type Resolver, useForm, useWatch } from 'react-hook-form'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  type AccountOptionsState,
  loadAccountOptions
} from '@renderer/components/customers/collection-payment-model'
import { SHORTCUTS } from '@renderer/shortcuts'
import { AppList } from '@renderer/components/list/AppList'
import type { ListViewState, RowAction } from '@renderer/components/list/list-model'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { useNewRecordShortcut } from '@renderer/components/shortcuts/useNewRecordShortcut'
import {
  INCOME_EXPENSE_STATUS_LABELS,
  INCOME_EXPENSE_TYPE_LABELS
} from '@shared/constants/income-expense'
import type { IncomeExpenseRecord } from '@shared/schemas/income-expense'
import { CASH_ACCOUNT_TYPE_LABELS } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import { formatDate } from '@shared/utils/date'
import {
  type IncomeExpensePeriod,
  type IncomeExpenseValues,
  type ListState,
  type TypeFilter,
  PERIOD_OPTIONS,
  TYPE_FILTER_OPTIONS,
  categoryOptions,
  convertValues,
  initialValues,
  loadIncomeExpenses,
  serverFieldErrors,
  summaryText,
  toListRequest
} from './income-expense-model'

/**
 * Kasa/banka > Gelir/gider (FR-34): faturası olmayan gelir ve giderler. Her kayıt bir hesaba bağlıdır;
 * kayıt ve kasa/banka hareketi birlikte yazılır. Kayıt silinmez, iptal edilir.
 */
export function IncomeExpenseTab(): React.JSX.Element {
  const [period, setPeriod] = useState<IncomeExpensePeriod>('month')
  const [type, setType] = useState<TypeFilter>('ALL')
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()

  const reload = useCallback(() => {
    setState({ status: 'loading' })
    setReloadKey((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadIncomeExpenses(window.api.incomeExpense, toListRequest(period, type)).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [period, type, reloadKey])

  const cancelRecord = async (id: number): Promise<void> => {
    try {
      const result = await window.api.incomeExpense.cancel({ id })
      if (result.ok) {
        void messageApi.success('Kayıt iptal edildi')
        reload()
      } else void messageApi.error(result.message)
    } catch {
      void messageApi.error('Kayıt iptal edilemedi. Tekrar deneyin.')
    }
  }

  useNewRecordShortcut(() => {
    setFormOpen(true)
  })

  const columns: ColumnsType<IncomeExpenseRecord> = [
    {
      title: 'Tarih',
      dataIndex: 'date',
      width: LIST_COLUMN_WIDTH.date,
      render: (v: string) => formatDate(v)
    },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 72,
      render: (v: IncomeExpenseRecord['type']) => INCOME_EXPENSE_TYPE_LABELS[v]
    },
    { title: 'Kategori', dataIndex: 'category', width: 170, ellipsis: true },
    { title: 'Hesap', dataIndex: 'cashAccountName', ellipsis: true },
    {
      title: 'Belge no',
      dataIndex: 'documentNo',
      width: 120,
      ellipsis: true,
      responsive: ['xxl'],
      render: (v: string | null) => v ?? '–'
    },
    {
      title: 'Açıklama',
      dataIndex: 'description',
      ellipsis: true,
      responsive: ['xl'],
      render: (v: string | null) => v ?? '–'
    },
    {
      title: 'Tutar',
      dataIndex: 'amount',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number, r) => (r.type === 'INCOME' ? '' : '−') + formatTL(v)
    },
    {
      title: 'Durum',
      dataIndex: 'status',
      width: LIST_COLUMN_WIDTH.status,
      render: (v: IncomeExpenseRecord['status']) => (
        <Tag color={v === 'ISSUED' ? 'success' : 'default'}>{INCOME_EXPENSE_STATUS_LABELS[v]}</Tag>
      )
    }
  ]

  const rowActions = (r: IncomeExpenseRecord): RowAction<IncomeExpenseRecord>[] =>
    r.status === 'ISSUED'
      ? [
          {
            key: 'cancel',
            label: 'İptal et',
            danger: true,
            confirm: {
              title: 'Kayıt iptal edilsin mi?',
              description: 'Kasa/banka hareketi ters kayıtla düzeltilir. Kayıt silinmez.',
              okText: 'İptal et'
            },
            onSelect: () => {
              void cancelRecord(r.id)
            }
          }
        ]
      : []

  const listState: ListViewState<IncomeExpenseRecord> =
    state.status === 'ready'
      ? { status: 'ready', items: state.data.items, total: state.data.items.length }
      : state.status === 'empty'
        ? { status: 'empty', hasFilters: false }
        : state

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      {messageHolder}
      <AppTableCard>
        <section aria-label="Gelir ve gider süzgeci" className="mht-list-toolbar">
          <Select<IncomeExpensePeriod>
            aria-label="Dönem"
            style={{ width: 130 }}
            value={period}
            options={PERIOD_OPTIONS}
            onChange={setPeriod}
          />
          <Select<TypeFilter>
            aria-label="Tür"
            style={{ width: 160 }}
            value={type}
            options={TYPE_FILTER_OPTIONS}
            onChange={setType}
          />
          {state.status === 'ready' ? (
            <Typography.Text type="secondary">
              Gelir {formatTL(state.data.incomeTotal)} · Gider {formatTL(state.data.expenseTotal)} ·{' '}
              {summaryText(state.data)}
            </Typography.Text>
          ) : null}
          <div style={{ flex: 1 }} />
          <Button
            type="primary"
            onClick={() => {
              setFormOpen(true)
            }}
          >
            Gelir/gider ekle
          </Button>
        </section>
      </AppTableCard>
      <AppTableCard>
        <AppList<IncomeExpenseRecord>
          state={listState}
          columns={columns}
          rowKey="id"
          actions={rowActions}
          rowLabel={(r) => r.category}
          labels={{
            loading: 'Gelir ve gider kayıtları yükleniyor',
            emptyTitle: 'Bu dönemde gelir veya gider kaydı yok',
            emptyHint: 'Faturası olmayan kira, faiz, banka masrafı gibi kayıtları buradan ekleyin',
            emptyFilteredTitle: 'Bu dönemde gelir veya gider kaydı yok',
            emptyFilteredHint:
              'Faturası olmayan kira, faiz, banka masrafı gibi kayıtları buradan ekleyin',
            totalNoun: 'kayıt',
            errorHint: 'Tekrar deneyin'
          }}
          onRetry={reload}
        />
      </AppTableCard>
      <Modal
        open={formOpen}
        title="Gelir/gider ekle"
        footer={null}
        destroyOnHidden
        mask={{ closable: false }}
        width={520}
        onCancel={() => {
          setFormOpen(false)
        }}
      >
        <IncomeExpenseForm
          onClose={() => {
            setFormOpen(false)
          }}
          onSaved={() => {
            setFormOpen(false)
            void messageApi.success('Kayıt eklendi')
            reload()
          }}
        />
      </Modal>
    </Space>
  )
}

interface FormProps {
  onClose: () => void
  onSaved: () => void
}

function IncomeExpenseForm({ onClose, onSaved }: FormProps): React.JSX.Element {
  const [accounts, setAccounts] = useState<AccountOptionsState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const resolver: Resolver<IncomeExpenseValues> = (values) => {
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
    setValue,
    formState: { errors }
  } = useForm<IncomeExpenseValues>({ resolver, defaultValues: initialValues() })
  const type = useWatch({ control, name: 'type' })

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
    const converted = convertValues(values)
    if (!converted.ok) return
    setSaving(true)
    try {
      const result = await window.api.incomeExpense.create(converted.input)
      if (result.ok) {
        onSaved()
        return
      }
      for (const [name, text] of Object.entries(serverFieldErrors(result.fieldErrors))) {
        setError(name as keyof IncomeExpenseValues, { message: text })
      }
      setFormError(result.message)
    } catch {
      setFormError('Kayıt eklenemedi. Tekrar deneyin.')
    } finally {
      setSaving(false)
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
        description="Önce Hesaplar sekmesinden bir hesap ekleyin"
      />
    )
  }

  const accountOptions = accounts.accounts.map((a) => ({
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
      <Controller
        name="type"
        control={control}
        render={({ field }) => (
          <Form.Item htmlFor={`income-expense-${field.name}`} label="Tür" required>
            <Select
              {...field}
              id={`income-expense-${field.name}`}
              autoFocus
              options={[
                { value: 'EXPENSE', label: INCOME_EXPENSE_TYPE_LABELS.EXPENSE },
                { value: 'INCOME', label: INCOME_EXPENSE_TYPE_LABELS.INCOME }
              ]}
              onChange={(value) => {
                field.onChange(value)
                setValue('category', null)
              }}
            />
          </Form.Item>
        )}
      />
      <Controller
        name="category"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`income-expense-${field.name}`}
            label="Kategori"
            required
            validateStatus={errors.category ? 'error' : undefined}
            help={errors.category?.message}
          >
            <Select
              {...field}
              id={`income-expense-${field.name}`}
              placeholder="Kategori seçin"
              options={categoryOptions(type)}
            />
          </Form.Item>
        )}
      />
      <Controller
        name="cashAccountId"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`income-expense-${field.name}`}
            label="Kasa/banka hesabı"
            required
            validateStatus={errors.cashAccountId ? 'error' : undefined}
            help={errors.cashAccountId?.message}
          >
            <Select
              {...field}
              id={`income-expense-${field.name}`}
              placeholder="Hesap seçin"
              options={accountOptions}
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
            htmlFor={`income-expense-${field.name}`}
            label="Tutar"
            required
            validateStatus={errors.amount ? 'error' : undefined}
            help={errors.amount?.message}
          >
            <Input
              {...field}
              id={`income-expense-${field.name}`}
              suffix="₺"
              inputMode="decimal"
              maxLength={20}
              className="mht-money-input"
            />
          </Form.Item>
        )}
      />
      <Controller
        name="date"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`income-expense-${field.name}`}
            label="Tarih"
            required
            validateStatus={errors.date ? 'error' : undefined}
            help={errors.date?.message}
          >
            <Input
              {...field}
              id={`income-expense-${field.name}`}
              maxLength={10}
              placeholder="GG.AA.YYYY"
            />
          </Form.Item>
        )}
      />
      <Controller
        name="documentNo"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`income-expense-${field.name}`}
            label="Belge no"
            validateStatus={errors.documentNo ? 'error' : undefined}
            help={errors.documentNo?.message}
          >
            <Input {...field} id={`income-expense-${field.name}`} maxLength={60} />
          </Form.Item>
        )}
      />
      <Controller
        name="description"
        control={control}
        render={({ field }) => (
          <Form.Item
            htmlFor={`income-expense-${field.name}`}
            label="Açıklama"
            validateStatus={errors.description ? 'error' : undefined}
            help={errors.description?.message}
          >
            <Input {...field} id={`income-expense-${field.name}`} maxLength={300} />
          </Form.Item>
        )}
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
