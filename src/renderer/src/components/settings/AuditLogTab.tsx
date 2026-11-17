import { SearchOutlined } from '@ant-design/icons'
import { Button, Input, Select, Table, Tag } from 'antd'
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
  formatLocalDateTime,
  loadAuditLogs,
  userText,
  withAuditFilterChange
} from '@renderer/pages/settings/audit-log-model'
import { tableScroll } from '@renderer/utils/table'
import type { AuditLogRecord } from '@shared/schemas/audit-log'

const SEARCH_DEBOUNCE_MS = 300

const COLUMNS: ColumnsType<AuditLogRecord> = [
  {
    title: 'Tarih ve saat',
    dataIndex: 'createdAt',
    width: 170,
    render: (v: string) => formatLocalDateTime(v)
  },
  {
    title: 'Eylem',
    dataIndex: 'action',
    width: 200,
    render: (v: string) => <Tag color="blue">{actionLabel(v)}</Tag>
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

/** Ayarlar > Denetim kayıtları: salt okunur liste; düzenleme veya silme işlemi yoktur. */
export function AuditLogTab(): React.JSX.Element {
  const [filters, setFilters] = useState<AuditLogFilters>(INITIAL_AUDIT_FILTERS)
  const [searchText, setSearchText] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; state: AuditListState } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [knownActions, setKnownActions] = useState<string[]>([])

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
        placeholder="Eylem veya ayrıntıda ara"
        aria-label="Denetim kaydı ara"
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value)
        }}
        style={{ width: 280 }}
      />
      <Select
        aria-label="Eylem türü"
        value={filters.action}
        options={[
          { value: ALL_ACTIONS, label: 'Tümü' },
          ...knownActions.map((a) => ({ value: a, label: actionLabel(a) }))
        ]}
        onChange={(action) => {
          setFilters((c) => withAuditFilterChange(c, { action }))
        }}
        style={{ width: 220 }}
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
          description="Arama metnini veya eylem türünü değiştirin"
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
    </div>
  )
}
