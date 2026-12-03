import { PlusOutlined, SearchOutlined, SwapOutlined } from '@ant-design/icons'
import { Button, Input, Select, Space, Tabs, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { CashAccountFormModal } from '@renderer/components/cash-accounts/CashAccountFormModal'
import type { CashAccountFormMode } from '@renderer/components/cash-accounts/cash-account-form-model'
import { CashMovementsModal } from '@renderer/components/cash-accounts/CashMovementsModal'
import { CashTransferModal } from '@renderer/components/cash-accounts/CashTransferModal'
import { TableSurface } from '@renderer/components/TableSurface'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { AppList } from '@renderer/components/list/AppList'
import type { RowAction } from '@renderer/components/list/list-model'
import { LIST_COLUMN_WIDTH, MONEY_COLUMN } from '@renderer/utils/table'
import { useNewRecordShortcut } from '@renderer/components/shortcuts/useNewRecordShortcut'
import type { CashAccountRecord } from '@shared/types/cash-account'
import { formatTL } from '@shared/utils/currency'
import {
  type CashAccountListFilters,
  INITIAL_FILTERS,
  type ListState,
  PAGE_SIZE_OPTIONS,
  STATUS_FILTER_OPTIONS,
  TYPE_FILTER_OPTIONS,
  TYPE_LABELS,
  TYPE_TAG_COLOR,
  bankText,
  loadCashAccounts,
  orDash,
  withFilterChange
} from './cash-accounts/cash-accounts-list-model'
import { IncomeExpenseTab } from './cash-accounts/IncomeExpenseTab'
import { CashDayTab } from './cash-accounts/CashDayTab'

const SEARCH_DEBOUNCE_MS = 300

type CashTab = 'accounts' | 'income-expense' | 'day'
let rememberedTab: CashTab = 'accounts'

/**
 * Kasa/banka sayfası (tablo stili): "Hesaplar" sekmesinde arama, tür ve durum süzgeci, sunucu tarafı
 * sayfalama; "Gün sonu raporu" sekmesinde FR-35 gün sonu kasa raporu. Seçili sekme uygulama açıkken
 * korunur.
 */
export function CashAccountsPage(): React.JSX.Element {
  const [tab, setTab] = useState<CashTab>(rememberedTab)
  const [filters, setFilters] = useState<CashAccountListFilters>(INITIAL_FILTERS)
  const [searchText, setSearchText] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; state: ListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [formTarget, setFormTarget] = useState<CashAccountFormMode | null>(null)
  const [movementsOf, setMovementsOf] = useState<CashAccountRecord | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()

  // Arama kutusu yazıldıkça her tuşta değil, kısa bir beklemeden sonra süzgece işlenir.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) =>
        current.search === searchText ? current : withFilterChange(current, { search: searchText })
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [searchText])

  // Yükleniyor durumu türetilir: yanıtın anahtarı güncel istekle uyuşmuyorsa veri henüz gelmemiştir.
  const requestKey = JSON.stringify([filters, reloadKey])
  const state: ListState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadCashAccounts(window.api.cashAccount, filters).then((next) => {
      // Daha yeni bir istek başladıysa eski yanıt yok sayılır.
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [filters, requestKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  const archive = useCallback(
    async (record: CashAccountRecord): Promise<void> => {
      setActionError(null)
      try {
        const result = await window.api.cashAccount.archive({ id: record.id })
        if (result.ok) reload()
        else setActionError(result.message)
      } catch {
        setActionError('Hesap pasife alınamadı. Tekrar deneyin.')
      }
    },
    [reload]
  )

  useNewRecordShortcut(() => {
    setFormTarget({ mode: 'create' })
  }, tab === 'accounts')

  const columns: ColumnsType<CashAccountRecord> = [
    {
      title: 'Hesap kodu',
      dataIndex: 'code',
      width: 110,
      responsive: ['xl'],
      render: (v: string | null) => orDash(v)
    },
    { title: 'Hesap adı', dataIndex: 'name', ellipsis: true },
    {
      title: 'Tür',
      dataIndex: 'type',
      width: 110,
      render: (type: CashAccountRecord['type']) => (
        <Tag color={TYPE_TAG_COLOR[type]}>{TYPE_LABELS[type]}</Tag>
      )
    },
    {
      title: 'Banka/IBAN',
      key: 'bank',
      width: 200,
      ellipsis: true,
      responsive: ['xxl'],
      render: (_: unknown, record) => bankText(record)
    },
    {
      title: 'Bakiye',
      dataIndex: 'balance',
      ...MONEY_COLUMN,
      width: LIST_COLUMN_WIDTH.money,
      render: (v: number) => formatTL(v)
    },
    {
      title: 'Durum',
      dataIndex: 'isActive',
      width: LIST_COLUMN_WIDTH.status,
      render: (active: boolean) => (active ? <Tag color="success">Aktif</Tag> : <Tag>Pasif</Tag>)
    }
  ]

  const rowActions = (record: CashAccountRecord): RowAction<CashAccountRecord>[] => [
    {
      key: 'edit',
      label: 'Düzenle',
      onSelect: () => {
        setFormTarget({ mode: 'edit', record })
      }
    },
    {
      key: 'movements',
      label: 'Kasa/banka hareketleri',
      onSelect: () => {
        setMovementsOf(record)
      }
    },
    ...(record.isActive
      ? [
          {
            key: 'archive',
            label: 'Pasife al',
            confirm: {
              title: 'Hesap pasife alınsın mı?',
              description: 'Kayıt silinmez; listede pasif olarak görünür.',
              okText: 'Pasife al'
            },
            onSelect: () => {
              void archive(record)
            }
          }
        ]
      : [])
  ]

  const toolbar = (
    <div className="mht-list-toolbar">
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Ad, kod, IBAN veya banka ile ara"
        aria-label="Hesap ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ flex: '1 1 200px', maxWidth: 300, minWidth: 160 }}
      />
      <Select
        aria-label="Hesap türü"
        value={filters.type}
        options={TYPE_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(type) => {
          setFilters((c) => withFilterChange(c, { type }))
        }}
        style={{ width: 160 }}
      />
      <Select
        aria-label="Durum"
        value={filters.status}
        options={STATUS_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(status) => {
          setFilters((c) => withFilterChange(c, { status }))
        }}
        style={{ width: 120 }}
      />
      <div style={{ flex: '1 1 0' }} />
      <Button
        icon={<SwapOutlined />}
        onClick={() => {
          setTransferOpen(true)
        }}
      >
        Virman
      </Button>
      <Button
        type="primary"
        icon={<PlusOutlined />}
        onClick={() => {
          setFormTarget({ mode: 'create' })
        }}
      >
        Yeni kasa/banka
      </Button>
    </div>
  )

  const body = (
    <AppList<CashAccountRecord>
      state={state}
      columns={columns}
      rowKey="id"
      onOpen={setMovementsOf}
      actions={rowActions}
      rowLabel={(r) => r.name}
      selectedKey={movementsOf?.id ?? null}
      pagination={{
        page: filters.page,
        pageSize: filters.pageSize,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onChange: (page, pageSize) => {
          setFilters((c) => ({ ...c, page, pageSize }))
        }
      }}
      labels={{
        loading: 'Hesaplar yükleniyor',
        emptyTitle: 'Henüz kasa veya banka hesabı bulunmuyor',
        emptyHint: 'Kasa, banka ve POS hesapları eklenince burada listelenir',
        emptyFilteredTitle: 'Aramaya uyan hesap bulunamadı',
        emptyFilteredHint: 'Arama metnini veya süzgeçleri değiştirin',
        totalNoun: 'hesap',
        errorHint: 'Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın.'
      }}
      onRetry={reload}
      onClearFilters={() => {
        setSearchText('')
        setFilters(INITIAL_FILTERS)
      }}
    />
  )

  return (
    <TableSurface>
      {messageHolder}
      <CashMovementsModal
        account={movementsOf}
        onClose={() => {
          setMovementsOf(null)
        }}
      />
      <CashTransferModal
        open={transferOpen}
        onClose={() => {
          setTransferOpen(false)
        }}
        onSaved={(notice) => {
          setTransferOpen(false)
          void messageApi.success(notice)
          reload()
        }}
      />
      <CashAccountFormModal
        target={formTarget}
        onClose={() => {
          setFormTarget(null)
        }}
        onSaved={(_record, notice) => {
          setFormTarget(null)
          void messageApi.success(notice)
          reload()
        }}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Kasa/banka
        </Typography.Title>
        <Tabs
          activeKey={tab}
          onChange={(key) => {
            rememberedTab = key as CashTab
            setTab(key as CashTab)
          }}
          destroyOnHidden
          items={[
            {
              key: 'accounts',
              label: 'Hesaplar',
              children: (
                <AppTableCard>
                  {toolbar}
                  {actionError ? (
                    <div style={{ padding: '0 12px 12px' }}>
                      <ErrorState message={actionError} />
                    </div>
                  ) : null}
                  {body}
                </AppTableCard>
              )
            },
            { key: 'income-expense', label: 'Gelir/gider', children: <IncomeExpenseTab /> },
            { key: 'day', label: 'Gün sonu raporu', children: <CashDayTab /> }
          ]}
        />
      </Space>
    </TableSurface>
  )
}
