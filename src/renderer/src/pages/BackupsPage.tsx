import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  MinusCircleOutlined,
  ReloadOutlined
} from '@ant-design/icons'
import { Alert, Button, Select, Space, Table, Tag, Tooltip, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { AppTableCard } from '@renderer/components/AppTableCard'
import { RestoreConfirmModal } from '@renderer/components/backups/RestoreConfirmModal'
import { GoogleDriveSection } from '@renderer/components/backups/GoogleDriveSection'
import { TableSurface } from '@renderer/components/TableSurface'
import { notifyBackupChanged } from '@renderer/components/layout/backup-indicator-model'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { tableScroll } from '@renderer/utils/table'
import type { BackupListItem, BackupLogRecord } from '@shared/constants/backup'
import { formatDateTime } from '@shared/utils/date'
import {
  BACKUP_NOW_HELP,
  SAVE_TO_FOLDER_HELP,
  formatBytes,
  runBackupNow,
  runSaveToFolder
} from './backups/backup-actions-model'
import {
  type BackupListFilters,
  type DriveTone,
  INITIAL_FILTERS,
  PENDING_REFRESH_MS,
  KIND_LABELS,
  type ListState,
  PAGE_SIZE_OPTIONS,
  ROW_STATUS_TEXT,
  type StatusState,
  TARGET_FILTER_OPTIONS,
  TARGET_LABELS,
  canSaveToFolder,
  driveStatusView,
  failureLabel,
  hasPendingDrive,
  loadBackupStatus,
  loadBackups,
  rowStatus,
  shortSha,
  summarizeStatus
} from './backups/backups-list-model'
import {
  type RestoreCandidate,
  canRestore,
  candidateFromRecord,
  runPickRestoreFile,
  RESTART_NOTICE,
  runRestore
} from './backups/restore-model'

/** Çalışan işlem: yeni yedek, klasöre kaydetme (yeni) veya listedeki bir yedeğin kaydı. */
type Running = { kind: 'now' } | { kind: 'folder'; backupId?: number } | { kind: 'pick' } | null

function StatusCell({ record }: { record: BackupLogRecord }): React.JSX.Element {
  const status = rowStatus(record)
  if (status === 'ok') {
    return (
      <Tag color="success" icon={<CheckCircleOutlined />}>
        {ROW_STATUS_TEXT.ok}
      </Tag>
    )
  }
  if (status === 'pruned') {
    return (
      <Tooltip title="Saklama kuralıyla dosyası silindi">
        <Tag icon={<DeleteOutlined />}>{ROW_STATUS_TEXT.pruned}</Tag>
      </Tooltip>
    )
  }
  // Neden etiketin altında düz metin olarak yazılır; dar sütunda satıra bölünebilir.
  return (
    <div>
      <Tag color="error" icon={<CloseCircleOutlined />}>
        {ROW_STATUS_TEXT.failed}
      </Tag>
      <div>
        <Typography.Text type="danger" style={{ fontSize: 12 }}>
          {failureLabel(record.errorCode)}
        </Typography.Text>
      </div>
    </div>
  )
}

const DRIVE_ICONS: Record<DriveTone, React.JSX.Element> = {
  success: <CheckCircleOutlined />,
  warning: <ClockCircleOutlined />,
  error: <CloseCircleOutlined />,
  default: <MinusCircleOutlined />
}

/** Yerel yedeğin Drive'a gönderim durumu: renk + metin + ikon, açıklama ipucunda. */
function DriveCell({ item }: { item: BackupListItem }): React.JSX.Element {
  const view = driveStatusView(item)
  if (!view) return <>—</>
  return (
    <Tooltip title={view.hint}>
      <Tag color={view.tone} icon={DRIVE_ICONS[view.tone]}>
        {view.text}
      </Tag>
    </Tooltip>
  )
}

/** Yedekleme sayfası (tablo stili): durum özeti, elle yedek, klasöre kaydetme ve yedek geçmişi. */
export function BackupsPage(): React.JSX.Element {
  const [filters, setFilters] = useState<BackupListFilters>(INITIAL_FILTERS)
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; state: ListState } | null>(null)
  const [status, setStatus] = useState<{ key: number; state: StatusState } | null>(null)
  const [running, setRunning] = useState<Running>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [restoreCandidate, setRestoreCandidate] = useState<RestoreCandidate | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [messageApi, messageHolder] = message.useMessage()

  const requestKey = JSON.stringify([filters, reloadKey])
  const listState: ListState = loaded?.key === requestKey ? loaded.state : { status: 'loading' }
  const statusState: StatusState = status?.key === reloadKey ? status.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadBackups(window.api.backup, filters).then((next) => {
      if (!cancelled) setLoaded({ key: requestKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [filters, requestKey])

  useEffect(() => {
    let cancelled = false
    void loadBackupStatus(window.api.backup).then((next) => {
      if (!cancelled) setStatus({ key: reloadKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  // Drive'a gönderilmeyi bekleyen yedek varken liste sessizce yenilenir (yükleniyor durumu
  // gösterilmez); "Bekliyor" kendiliğinden "Gönderildi" olur.
  const drivePending = hasPendingDrive(listState)
  useEffect(() => {
    if (!drivePending) return
    const timer = setInterval(() => {
      void loadBackups(window.api.backup, filters).then((next) => {
        if (next.status !== 'ready') return
        setLoaded((prev) => (prev?.key === requestKey ? { key: requestKey, state: next } : prev))
      })
    }, PENDING_REFRESH_MS)
    return () => {
      clearInterval(timer)
    }
  }, [drivePending, filters, requestKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
    // Üst çubuktaki yedek göstergesi de hemen güncellensin.
    notifyBackupChanged()
  }, [])

  const backupNow = useCallback(async (): Promise<void> => {
    setRunning({ kind: 'now' })
    setActionError(null)
    const result = await runBackupNow(window.api.backup)
    setRunning(null)
    if (result.ok) void messageApi.success(result.notice)
    else setActionError(result.message)
    reload()
  }, [messageApi, reload])

  const saveToFolder = useCallback(
    async (backupId?: number): Promise<void> => {
      setRunning({ kind: 'folder', backupId })
      setActionError(null)
      const result = await runSaveToFolder(window.api.backup, backupId)
      setRunning(null)
      if (!result.ok) setActionError(result.message)
      else if (result.notice) void messageApi.success(result.notice)
      reload()
    },
    [messageApi, reload]
  )

  const openRestore = useCallback((candidate: RestoreCandidate) => {
    setRestoreError(null)
    setRestoreCandidate(candidate)
  }, [])

  const pickRestoreFile = useCallback(async (): Promise<void> => {
    setRunning({ kind: 'pick' })
    setActionError(null)
    const result = await runPickRestoreFile(window.api.backup, formatDateTime)
    setRunning(null)
    if (!result.ok) setActionError(result.message)
    else if (result.candidate) openRestore(result.candidate)
  }, [openRestore])

  const confirmRestore = useCallback(
    async (candidate: RestoreCandidate): Promise<void> => {
      setRestoring(true)
      setRestoreError(null)
      const result = await runRestore(window.api.backup, candidate.request)
      if (result.ok) {
        // Uygulama birkaç yüz milisaniye içinde yeniden başlar; pencere kilitli kalır.
        void messageApi.loading(RESTART_NOTICE, 0)
        return
      }
      setRestoring(false)
      setRestoreError(result.message)
    },
    [messageApi]
  )

  const busy = running !== null || restoring
  const savingNewToFolder = running?.kind === 'folder' && running.backupId === undefined

  const columns: ColumnsType<BackupListItem> = [
    {
      title: 'Tarih',
      dataIndex: 'createdAt',
      width: 125,
      render: (v: string) => formatDateTime(v)
    },
    {
      title: 'Tür',
      dataIndex: 'kind',
      width: 95,
      render: (k: BackupLogRecord['kind']) => KIND_LABELS[k]
    },
    {
      title: 'Hedef',
      dataIndex: 'target',
      width: 100,
      render: (t: BackupLogRecord['target']) => TARGET_LABELS[t]
    },
    {
      title: 'Durum',
      key: 'status',
      width: 140,
      render: (_: unknown, record) => <StatusCell record={record} />
    },
    {
      title: 'Drive',
      key: 'drive',
      width: 125,
      render: (_: unknown, record) => <DriveCell item={record} />
    },
    {
      title: 'Dosya',
      dataIndex: 'fileName',
      width: 150,
      ellipsis: true,
      render: (v: string | null) => v ?? '—'
    },
    {
      title: 'Boyut',
      dataIndex: 'sizeBytes',
      width: 80,
      align: 'right',
      render: (v: number | null) => (v === null ? '—' : formatBytes(v))
    },
    {
      title: 'Sağlama toplamı',
      dataIndex: 'sha256',
      width: 120,
      render: (v: string | null) =>
        v ? (
          <Tooltip title={v}>
            <Typography.Text code>{shortSha(v)}</Typography.Text>
          </Tooltip>
        ) : (
          '—'
        )
    },
    {
      title: 'İşlemler',
      key: 'actions',
      width: 170,
      render: (_: unknown, record) => (
        <Space size={0} wrap>
          {canRestore(record) ? (
            <Button
              size="small"
              type="link"
              disabled={busy}
              onClick={() => {
                openRestore(candidateFromRecord(record, formatDateTime))
              }}
            >
              Geri yükle
            </Button>
          ) : null}
          {canSaveToFolder(record) ? (
            <Button
              size="small"
              type="link"
              disabled={busy}
              loading={running?.kind === 'folder' && running.backupId === record.id}
              onClick={() => {
                void saveToFolder(record.id)
              }}
            >
              Klasöre kaydet
            </Button>
          ) : null}
        </Space>
      )
    }
  ]

  let statusBlock: React.JSX.Element
  switch (statusState.status) {
    case 'loading':
      statusBlock = <LoadingState message="Yedek durumu yükleniyor" />
      break
    case 'error':
      statusBlock = <ErrorState message={statusState.message} onRetry={reload} />
      break
    case 'ready': {
      const summary = summarizeStatus(statusState.data, new Date(), formatDateTime)
      statusBlock = (
        <Alert
          type={summary.tone}
          showIcon
          title={summary.title}
          description={summary.detail ?? undefined}
        />
      )
      break
    }
  }

  const toolbar = (
    <div className="mht-list-toolbar">
      <Button
        type="primary"
        loading={running?.kind === 'now'}
        disabled={busy && running?.kind !== 'now'}
        onClick={() => {
          void backupNow()
        }}
      >
        {running?.kind === 'now' ? 'Yedek alınıyor' : 'Şimdi yedekle'}
      </Button>
      <Tooltip title={SAVE_TO_FOLDER_HELP}>
        <Button
          loading={savingNewToFolder}
          disabled={busy && !savingNewToFolder}
          onClick={() => {
            void saveToFolder()
          }}
        >
          Yeni yedeği klasöre / USB’ye kaydet
        </Button>
      </Tooltip>
      <Button
        loading={running?.kind === 'pick'}
        disabled={busy && running?.kind !== 'pick'}
        onClick={() => {
          void pickRestoreFile()
        }}
      >
        Dosyadan geri yükle
      </Button>
      <div style={{ flex: 1 }} />
      <Select
        aria-label="Yedek hedefi"
        value={filters.target}
        options={TARGET_FILTER_OPTIONS.map((o) => ({ ...o }))}
        onChange={(target) => {
          setFilters((c) => ({ ...c, target, page: 1 }))
        }}
        style={{ width: 160 }}
      />
      <Tooltip title="Yenile">
        <Button aria-label="Listeyi yenile" icon={<ReloadOutlined />} onClick={reload} />
      </Tooltip>
    </div>
  )

  let body: React.JSX.Element
  switch (listState.status) {
    case 'loading':
      body = <LoadingState message="Yedekler yükleniyor" />
      break
    case 'error':
      body = (
        <div style={{ padding: 12 }}>
          <ErrorState
            message={listState.message}
            hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
            onRetry={reload}
          />
        </div>
      )
      break
    case 'empty':
      body = listState.hasFilters ? (
        <EmptyState
          title="Bu hedefte yedek kaydı yok"
          description="Hedef süzgecini değiştirin"
          action={
            <Button
              onClick={() => {
                setFilters(INITIAL_FILTERS)
              }}
            >
              Süzgeci temizle
            </Button>
          }
        />
      ) : (
        <EmptyState
          title="Henüz yedek alınmadı"
          description="Otomatik ve elle alınan yedekler burada listelenir"
        />
      )
      break
    case 'ready':
      body = (
        <Table<BackupListItem>
          size="small"
          rowKey="id"
          scroll={tableScroll(columns)}
          columns={columns}
          dataSource={listState.items}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: listState.total,
            showSizeChanger: true,
            pageSizeOptions: [...PAGE_SIZE_OPTIONS],
            showTotal: (total) => `Toplam ${String(total)} kayıt`
          }}
          onChange={(pagination) => {
            const size = pagination.pageSize
            setFilters((c) => ({
              ...c,
              page: pagination.current ?? 1,
              pageSize: size === 25 || size === 50 || size === 100 ? size : c.pageSize
            }))
          }}
        />
      )
      break
  }

  return (
    <TableSurface>
      {messageHolder}
      <RestoreConfirmModal
        candidate={restoreCandidate}
        running={restoring}
        error={restoreError}
        onConfirm={(candidate) => {
          void confirmRestore(candidate)
        }}
        onClose={() => {
          setRestoreCandidate(null)
          setRestoreError(null)
        }}
      />
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Yedekleme
        </Typography.Title>
        {statusBlock}
        <GoogleDriveSection
          onNotice={(notice) => {
            void messageApi.info(notice)
          }}
        />
        <AppTableCard>
          {toolbar}
          {actionError ? (
            <div style={{ padding: '0 12px 12px' }}>
              <ErrorState message={actionError} />
            </div>
          ) : null}
          {body}
        </AppTableCard>
        <Typography.Text type="secondary">{BACKUP_NOW_HELP}</Typography.Text>
      </Space>
    </TableSurface>
  )
}
