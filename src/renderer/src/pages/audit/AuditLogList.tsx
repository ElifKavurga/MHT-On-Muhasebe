import { SearchOutlined } from '@ant-design/icons'
import { Button, DatePicker, Input, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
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
import { tableScroll } from '@renderer/utils/table'
import type { AuditLogRecord } from '@shared/schemas/audit-log'

const SEARCH_DEBOUNCE_MS = 300

const COLUMNS: ColumnsType<AuditLogRecord> = [
  {
    title: 'Tarih ve saat',
    dataIndex: 'createdAt',
    width: 170,
    render: (v: string) => formatLocalDateTime(v, 'Europe/Istanbul')
  },
  {
    title: 'İşlem',
    dataIndex: 'action',
    width: 220,
    render: (v: string) => <Tag>{actionLabel(v)}</Tag>
  },
  {
    title: 'Açıklama',
    key: 'detail',
    width: 260,
    ellipsis: true,
    render: (_: unknown, record) => detailText(record)
  },
  {
    title: 'Kullanıcı',
    key: 'user',
    width: 140,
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
        style={{ width: 280 }}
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
      <div style={{ flex: 1 }} />
      <ExportButton
        target={{ list: 'audit-log', filters: toAuditFilter(filters) }}
        disabled={state.status !== 'ready'}
      />
    </div>
  )

  let body: React.JSX.Element
  switch (state.status) {
    case 'loading':
      body = <LoadingState message="Denetim kayıtları yükleniyor" />
      break
    case 'error':
      body = (
        <ErrorState
          message={state.message}
          hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
          onRetry={reload}
        />
      )
      break
    case 'empty':
      body = state.hasFilters ? (
        <EmptyState
          title="Aramaya uyan kayıt bulunamadı"
          description="Arama metnini, işlemi, varlık türünü veya tarih aralığını değiştirin"
          action={
            <Button
              onClick={() => {
                setSearchText('')
                setFilters(INITIAL_AUDIT_FILTERS)
              }}
            >
              Süzgeçleri temizle
            </Button>
          }
        />
      ) : (
        <EmptyState
          title="Henüz denetim kaydı bulunmuyor"
          description="Kaydedilen işlemler burada salt okunur olarak listelenir"
        />
      )
      break
    case 'ready':
      body = (
        <Table<AuditLogRecord>
          size="small"
          rowKey="id"
          scroll={tableScroll(COLUMNS)}
          columns={COLUMNS}
          dataSource={state.items}
          rowClassName={() => 'mht-dash-clickable'}
          onRow={(_, i) => ({
            tabIndex: 0,
            onClick: () => {
              setDetailIndex(i ?? null)
            },
            onKeyDown: (e) => {
              if (e.key === 'Enter') setDetailIndex(i ?? null)
            }
          })}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: state.total,
            showSizeChanger: true,
            pageSizeOptions: [...AUDIT_PAGE_SIZE_OPTIONS],
            showTotal: (total) => `Toplam ${String(total)} kayıt`
          }}
          onChange={(pagination) => {
            setFilters((c) =>
              pagination.pageSize !== undefined && pagination.pageSize !== c.pageSize
                ? withAuditFilterChange(c, { pageSize: pagination.pageSize })
                : { ...c, page: pagination.current ?? 1 }
            )
          }}
        />
      )
      break
  }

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
