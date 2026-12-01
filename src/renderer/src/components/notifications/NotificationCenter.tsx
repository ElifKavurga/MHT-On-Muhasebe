import {
  BellOutlined,
  CheckOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  WarningOutlined
} from '@ant-design/icons'
import {
  Alert,
  Badge,
  Button,
  Drawer,
  Pagination,
  Segmented,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography
} from 'antd'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { DashboardRecordModals } from '@renderer/pages/dashboard/DashboardRecordModals'
import { type OpenedRecord, openRecord } from '@renderer/pages/dashboard/record-target'
import type {
  NotificationFilter,
  NotificationRecord,
  NotificationSeverity
} from '@shared/schemas/notification'
import { formatDateTime } from '@shared/utils/date'
import {
  DEFAULT_LIST_FILTERS,
  FILTER_OPTIONS,
  type ListFilters,
  type ListState,
  NOTIFICATIONS_CHANGED_EVENT,
  NOTIFICATION_PAGE_SIZE,
  NOTIFICATION_REFRESH_MS,
  SEVERITY_FILTER_OPTIONS,
  SEVERITY_LABELS,
  SEVERITY_TAG,
  TARGET_LABELS,
  type UnreadState,
  badgeText,
  bellLabel,
  emptyText,
  loadList,
  loadUnread,
  markAllRead,
  markRead,
  notificationTarget,
  stateText
} from './notification-model'
import './notifications.css'

const SEVERITY_ICON: Record<NotificationSeverity, ReactNode> = {
  INFO: <InfoCircleOutlined />,
  WARNING: <WarningOutlined />,
  CRITICAL: <ExclamationCircleOutlined />
}

const BADGE_COLOR: Record<NotificationSeverity, string> = {
  INFO: '#1550f0',
  WARNING: '#d48806',
  CRITICAL: '#cf1322'
}

const announceChange = (): void => {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT))
}

interface ItemProps {
  n: NotificationRecord
  onOpen: (n: NotificationRecord) => void
  onMarkRead: (n: NotificationRecord) => void
}

function NotificationItem({ n, onOpen, onMarkRead }: ItemProps): React.JSX.Element {
  const target = notificationTarget(n)
  const unread = n.readAt === null && n.resolvedAt === null
  return (
    <li
      className={`mht-notification${unread ? ' mht-notification-unread' : ''}${n.resolvedAt ? ' mht-notification-resolved' : ''}`}
    >
      <div className="mht-notification-head">
        <Tag color={SEVERITY_TAG[n.severity]} icon={SEVERITY_ICON[n.severity]}>
          {SEVERITY_LABELS[n.severity]}
        </Tag>
        <Typography.Text strong={unread} className="mht-notification-title">
          {n.title}
        </Typography.Text>
      </div>
      <Typography.Paragraph className="mht-notification-reason">{n.reason}</Typography.Paragraph>
      <div className="mht-notification-foot">
        <Typography.Text type="secondary">
          {formatDateTime(n.updatedAt)} · {stateText(n)}
        </Typography.Text>
        <Space size={4}>
          {unread ? (
            <Button
              size="small"
              icon={<CheckOutlined />}
              onClick={() => {
                onMarkRead(n)
              }}
            >
              Okundu
            </Button>
          ) : null}
          {target ? (
            <Button
              size="small"
              type="link"
              onClick={() => {
                onOpen(n)
              }}
            >
              {TARGET_LABELS[target.kind]}
            </Button>
          ) : null}
        </Space>
      </div>
    </li>
  )
}

/**
 * Bildirim merkezi (S6-A4.4, FR-48): üst çubukta zil (okunmamış sayısı, en yüksek önemin rengi) ve
 * sağdan açılan panel. Panelde okunmamış/açık/tümü ve önem süzgeci, okundu ve tümünü okundu sayma,
 * ilgili kayda gitme (kaydın kendi ayrıntı penceresi; açılınca bildirim okundu sayılır). Kapanan
 * bildirimler "Tümü"nde "Kapandı" yazısıyla görünür. Zil dakikada bir, pencere öne gelince ve panelde
 * işlem yapılınca yenilenir; her sorguda kurallar sunucuda yeniden değerlendirilir.
 */
export function NotificationCenter(): React.JSX.Element {
  const [unread, setUnread] = useState<UnreadState>({ status: 'loading' })
  const [open, setOpen] = useState(false)
  const [filters, setFilters] = useState<ListFilters>(DEFAULT_LIST_FILTERS)
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [listKey, setListKey] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)
  const [opened, setOpened] = useState<OpenedRecord | null>(null)

  const refreshUnread = useCallback(() => {
    void loadUnread(window.api.notification).then((next) => {
      // Geçici bir hata eski sayıyı silmesin.
      setUnread((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next))
    })
  }, [])

  useEffect(() => {
    refreshUnread()
    const timer = setInterval(refreshUnread, NOTIFICATION_REFRESH_MS)
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshUnread)
    window.addEventListener('focus', refreshUnread)
    return () => {
      clearInterval(timer)
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refreshUnread)
      window.removeEventListener('focus', refreshUnread)
    }
  }, [refreshUnread])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void loadList(window.api.notification, filters).then((next) => {
      if (!cancelled) setList(next)
    })
    return () => {
      cancelled = true
    }
  }, [open, filters, listKey])

  const reloadList = (): void => {
    setListKey((k) => k + 1)
  }

  const changeFilters = (next: Partial<ListFilters>): void => {
    setList({ status: 'loading' })
    setFilters((f) => ({ ...f, page: 1, ...next }))
  }

  const afterAction = (error: string | null): void => {
    setActionError(error)
    reloadList()
    announceChange()
  }

  const onMarkRead = (n: NotificationRecord): void => {
    void markRead(window.api.notification, n.id).then(afterAction)
  }

  const onOpenRecord = (n: NotificationRecord): void => {
    const target = notificationTarget(n)
    if (!target) return
    setActionError(null)
    void openRecord(window.api, target).then((outcome) => {
      if (!outcome.ok) {
        setActionError(outcome.message)
        return
      }
      setOpened(outcome.opened)
      if (n.readAt === null && n.resolvedAt === null) {
        void markRead(window.api.notification, n.id).then(afterAction)
      }
    })
  }

  const state = unread.status === 'ready' ? unread.data : null
  const label =
    unread.status === 'ready'
      ? bellLabel(unread.data)
      : unread.status === 'loading'
        ? 'Bildirimler yükleniyor'
        : 'Bildirim sayısı okunamadı'

  return (
    <>
      <Tooltip title={label}>
        <Badge
          count={state && state.unread > 0 ? badgeText(state.unread) : 0}
          size="small"
          color={state?.highest ? BADGE_COLOR[state.highest] : undefined}
          offset={[-4, 4]}
        >
          <Button
            type="text"
            aria-label={label}
            icon={<BellOutlined />}
            onClick={() => {
              setActionError(null)
              setList({ status: 'loading' })
              setOpen(true)
            }}
          />
        </Badge>
      </Tooltip>

      <Drawer
        title="Bildirimler"
        placement="right"
        size={460}
        open={open}
        onClose={() => {
          setOpen(false)
          refreshUnread()
        }}
        extra={
          <Button
            size="small"
            disabled={!state || state.unread === 0}
            onClick={() => {
              void markAllRead(window.api.notification).then(afterAction)
            }}
          >
            Tümünü okundu say
          </Button>
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <div className="mht-notification-filters">
            <Segmented<NotificationFilter>
              options={[...FILTER_OPTIONS]}
              value={filters.filter}
              onChange={(filter) => {
                changeFilters({ filter })
              }}
            />
            <Select
              aria-label="Önem"
              size="small"
              value={filters.severity}
              options={SEVERITY_FILTER_OPTIONS.map((o) => ({ ...o }))}
              onChange={(severity) => {
                changeFilters({ severity })
              }}
              style={{ width: 130 }}
            />
          </div>

          {actionError ? (
            <Alert
              type="error"
              showIcon
              title={actionError}
              closable={{
                onClose: () => {
                  setActionError(null)
                }
              }}
            />
          ) : null}

          {list.status === 'loading' ? (
            <LoadingState message="Bildirimler yükleniyor" />
          ) : list.status === 'error' ? (
            <ErrorState message={list.message} hint="Tekrar deneyin" onRetry={reloadList} />
          ) : list.data.items.length === 0 ? (
            <EmptyState {...emptyText(filters.filter)} />
          ) : (
            <>
              <ul className="mht-notification-list" aria-label="Bildirim listesi">
                {list.data.items.map((n) => (
                  <NotificationItem
                    key={n.id}
                    n={n}
                    onOpen={onOpenRecord}
                    onMarkRead={onMarkRead}
                  />
                ))}
              </ul>
              {list.data.total > NOTIFICATION_PAGE_SIZE ? (
                <Pagination
                  size="small"
                  current={filters.page}
                  pageSize={NOTIFICATION_PAGE_SIZE}
                  total={list.data.total}
                  onChange={(page) => {
                    setList({ status: 'loading' })
                    setFilters((f) => ({ ...f, page }))
                  }}
                  showSizeChanger={false}
                />
              ) : null}
            </>
          )}
          <Typography.Text type="secondary" className="mht-notification-note">
            Uyarılar açıklanabilir kurallarla üretilir ve karar desteğidir; resmî muhasebe değildir.
            Koşul ortadan kalkınca bildirim kendiliğinden kapanır.
          </Typography.Text>
        </Space>
      </Drawer>

      <DashboardRecordModals
        opened={opened}
        onClose={() => {
          setOpened(null)
        }}
        onChanged={() => {
          reloadList()
          announceChange()
        }}
      />
    </>
  )
}
