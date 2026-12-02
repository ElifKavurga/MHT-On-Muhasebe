import { SearchOutlined } from '@ant-design/icons'
import { DatePicker, Input, Select, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppList } from '@renderer/components/list/AppList'
import {
  ALL_ACTIONS,
  AUDIT_PAGE_SIZE_OPTIONS,
  type AuditListState,
  type AuditLogFilters,
  INITIAL_AUDIT_FILTERS,
  actionLabel,
  detailText,
  entityTypeLabel,
  toAuditFilter,
  formatLocalDateTime,
  loadAuditLogs,
  userText,
  withAuditFilterChange
} from './audit-log-model'
import { AuditDetailModal } from './AuditDetailModal'
import { ExportButton } from '@renderer/components/export/ExportButton'
import { displayDateToIso } from '../reports/reports-model'
import type { AuditLogRecord } from '@shared/schemas/audit-log'

const SEARCH_DEBOUNCE_MS = 300

const COLUMNS: ColumnsType<AuditLogRecord> = [
  {
    title: 'Tarih ve saat',
    dataIndex: 'createdAt',
    width: 150,
    render: (v: string) => formatLocalDateTime(v, 'Europe/Istanbul')
  },
  {
    title: 'İşlem',
    dataIndex: 'action',
    width: 200,
    render: (v: string) => <Tag>{actionLabel(v)}</Tag>
  },
  {
    title: 'Açıklama',
    key: 'detail',
    ellipsis: true,
    render: (_: unknown, record) => detailText(record)
  },
  {
    title: 'Kullanıcı',
    key: 'user',
    width: 120,
    responsive: ['xl'],
    render: (_: unknown, record) => userText(record)
  }
]

/**
 * Denetim kaydı listesi (salt okunur; düzenleme/silme yok): arama, işlem, varlık türü ve tarih
 * aralığı süzgeci, sunucu tarafı sayfalama, Excel/CSV. Satıra tıklayınca (veya Enter) ayrıntı açılır.
 */
export function AuditLogList(): React.JSX.Element {
  const [filters, setFilters] = useState<AuditLogFilters>(INITIAL_AUDIT_FILTERS)
  const [searchText, setSearchText] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; state: AuditListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [knownActions, setKnownActions] = useState<string[]>([])
  const [knownEntities, setKnownEntities] = useState<string[]>([])
  const [detailIndex, setDetailIndex] = useState<number | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((c) =>
        c.search === searchText ? c : withAuditFilterChange(c, { search: searchText })
      )
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [searchText])

  const requestKey = JSON.stringify([filters, reloadKey])
  const state: AuditListState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadAuditLogs(window.api.auditLog, filters).then((next) => {
      if (cancelled) return
      setLoaded({ key: requestKey, state: next })
      if (next.status === 'ready' || next.status === 'empty') {
        // Eylem seçenekleri her yanıtla tazelenir; süzgeç boş sonuç verse de seçenekler kalır.
        setKnownActions((prev) => (next.actions.length > 0 ? next.actions : prev))
        setKnownEntities((prev) => (next.entityTypes.length > 0 ? next.entityTypes : prev))
      }
    })
    return () => {
      cancelled = true
    }
  }, [filters, requestKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  const toolbar = (
    <div className="mht-list-toolbar">
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="İşlem veya ayrıntıda ara"
        aria-label="Denetim kaydı ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ flex: '1 1 200px', maxWidth: 280, minWidth: 160 }}
      />
      <Select
        aria-label="İşlem"
        showSearch={{ optionFilterProp: 'label' }}
        value={filters.action}
        options={[
          { value: ALL_ACTIONS, label: 'Tüm işlemler' },
          ...knownActions.map((a) => ({ value: a, label: actionLabel(a) }))
        ]}
        onChange={(action) => {
          setFilters((c) => withAuditFilterChange(c, { action }))
        }}
        style={{ width: 240 }}
      />
      <Select
        aria-label="Varlık türü"
        showSearch={{ optionFilterProp: 'label' }}
        value={filters.entityType}
        options={[
          { value: ALL_ACTIONS, label: 'Tüm varlıklar' },
          ...knownEntities.map((t) => ({ value: t, label: entityTypeLabel(t) }))
        ]}
        onChange={(entityType) => {
          setFilters((c) => withAuditFilterChange(c, { entityType }))
        }}
        style={{ width: 190 }}
      />
      <DatePicker.RangePicker
        format="DD.MM.YYYY"
        aria-label="Tarih aralığı"
        placeholder={['Başlangıç', 'Bitiş']}
        allowEmpty={[true, true]}
        onChange={(_, texts) => {
          const [from, to] = texts
          setFilters((c) =>
            withAuditFilterChange(c, {
              dateFrom: displayDateToIso(from),
              dateTo: displayDateToIso(to)
            })
          )
        }}
      />
      <div style={{ flex: '1 1 0' }} />
      <ExportButton
        target={{ list: 'audit-log', filters: toAuditFilter(filters) }}
        disabled={state.status !== 'ready'}
      />
    </div>
  )

  const body = (
    <AppList<AuditLogRecord>
      state={state}
      columns={COLUMNS}
      rowKey="id"
      onOpen={(row) => {
        const i = state.status === 'ready' ? state.items.indexOf(row) : -1
        setDetailIndex(i >= 0 ? i : null)
      }}
      selectedKey={
        state.status === 'ready' && detailIndex !== null
          ? (state.items[detailIndex]?.id ?? null)
          : null
      }
      pagination={{
        page: filters.page,
        pageSize: filters.pageSize,
        pageSizeOptions: AUDIT_PAGE_SIZE_OPTIONS,
        onChange: (page, pageSize) => {
          setFilters((c) =>
            pageSize !== c.pageSize ? withAuditFilterChange(c, { pageSize }) : { ...c, page }
          )
        }
      }}
      labels={{
        loading: 'Denetim kayıtları yükleniyor',
        emptyTitle: 'Henüz denetim kaydı bulunmuyor',
        emptyHint: 'Kaydedilen işlemler burada salt okunur olarak listelenir',
        emptyFilteredTitle: 'Aramaya uyan kayıt bulunamadı',
        emptyFilteredHint: 'Arama metnini, işlemi, varlık türünü veya tarih aralığını değiştirin',
        totalNoun: 'kayıt',
        errorHint: 'Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın.'
      }}
      onRetry={reload}
      onClearFilters={() => {
        setSearchText('')
        setFilters(INITIAL_AUDIT_FILTERS)
      }}
    />
  )

  return (
    <div>
      {toolbar}
      {body}
      <AuditDetailModal
        records={state.status === 'ready' ? state.items : []}
        index={detailIndex}
        onIndexChange={setDetailIndex}
      />
    </div>
  )
}
