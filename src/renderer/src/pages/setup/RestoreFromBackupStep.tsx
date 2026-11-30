import { CloudDownloadOutlined, FolderOpenOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Divider, Space, Table, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useState } from 'react'
import { RestoreConfirmModal } from '@renderer/components/backups/RestoreConfirmModal'
import { EmptyState } from '@renderer/components/common/EmptyState'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { formatDateTime } from '@shared/utils/date'
import { formatBytes } from '../backups/backup-actions-model'
import { KIND_LABELS } from '../backups/backups-list-model'
import {
  type GoogleLoadState,
  WAITING_TEXT,
  loadGoogleStatus,
  runCancelConnect,
  runConnect
} from '../backups/google-model'
import { RESTART_NOTICE, type RestoreCandidate } from '../backups/restore-model'
import {
  type DriveBackupItem,
  type DriveListState,
  EMPTY_FOLDER,
  EMPTY_NO_FOLDER,
  RESTORE_INTRO,
  googleUsable,
  loadDriveBackups,
  runDownload,
  runSetupPick,
  runSetupRestore
} from './restore-from-backup-model'

interface RestoreFromBackupStepProps {
  /** Seçim ekranına dön ("Yeni kurulum" / "Yedekten geri dön"). */
  onBack: () => void
}

type Running = { kind: 'connect' } | { kind: 'download'; fileId: string } | { kind: 'pick' } | null

/**
 * Kurulum sihirbazında "Yedekten geri dön" (S5-A6.1): Google Drive'daki yedeklerden veya
 * USB/klasördeki dosyadan geri yükleme. Geri yüklemeden sonra uygulama yeniden başlar ve giriş
 * ekranı yedekteki kullanıcıyla açılır.
 */
export function RestoreFromBackupStep({ onBack }: RestoreFromBackupStepProps): React.JSX.Element {
  const api = window.api.setup
  const [google, setGoogle] = useState<GoogleLoadState>({ status: 'loading' })
  const [loadedList, setLoadedList] = useState<{ key: number; state: DriveListState } | null>(null)
  const [listKey, setListKey] = useState(0)
  const [running, setRunning] = useState<Running>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [candidate, setCandidate] = useState<RestoreCandidate | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [messageApi, messageHolder] = message.useMessage()

  const refreshGoogle = useCallback(() => {
    void loadGoogleStatus({ getStatus: api.googleStatus }).then(setGoogle)
  }, [api])

  useEffect(() => {
    refreshGoogle()
  }, [refreshGoogle])

  const connected = google.status === 'ready' && google.data.state === 'connected'
  // Yenile'ye basınca anahtar değişir; yeni liste gelene kadar yükleniyor gösterilir.
  const list: DriveListState =
    loadedList?.key === listKey ? loadedList.state : { status: 'loading' }

  useEffect(() => {
    if (!connected) return
    let cancelled = false
    void loadDriveBackups(api).then((next) => {
      if (!cancelled) setLoadedList({ key: listKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [api, connected, listKey])

  const connect = useCallback(async (): Promise<void> => {
    setRunning({ kind: 'connect' })
    setActionError(null)
    const result = await runConnect({ connect: api.googleConnect })
    setRunning(null)
    if (!result.ok) setActionError(result.message)
    refreshGoogle()
  }, [api, refreshGoogle])

  const download = useCallback(
    async (item: DriveBackupItem): Promise<void> => {
      setRunning({ kind: 'download', fileId: item.fileId })
      setActionError(null)
      const result = await runDownload(api, item, formatDateTime)
      setRunning(null)
      if (!result.ok) {
        setActionError(result.message)
        return
      }
      setRestoreError(null)
      setCandidate(result.candidate)
    },
    [api]
  )

  const pickFile = useCallback(async (): Promise<void> => {
    setRunning({ kind: 'pick' })
    setActionError(null)
    const result = await runSetupPick(api, formatDateTime)
    setRunning(null)
    if (!result.ok) setActionError(result.message)
    else if (result.candidate) {
      setRestoreError(null)
      setCandidate(result.candidate)
    }
  }, [api])

  const confirmRestore = useCallback(
    async (selected: RestoreCandidate): Promise<void> => {
      setRestoring(true)
      setRestoreError(null)
      const result = await runSetupRestore(api, selected)
      if (result.ok) {
        void messageApi.loading(RESTART_NOTICE, 0)
        return
      }
      setRestoring(false)
      setRestoreError(result.message)
    },
    [api, messageApi]
  )

  const busy = running !== null || restoring

  const columns: ColumnsType<DriveBackupItem> = [
    { title: 'Yedek tarihi', dataIndex: 'createdAt', render: (v: string) => formatDateTime(v) },
    {
      title: 'Tür',
      dataIndex: 'kind',
      width: 130,
      render: (k: DriveBackupItem['kind']) => KIND_LABELS[k]
    },
    {
      title: 'Boyut',
      dataIndex: 'sizeBytes',
      width: 90,
      align: 'right',
      render: (v: number | null) => (v === null ? '—' : formatBytes(v))
    },
    {
      title: '',
      key: 'action',
      width: 110,
      render: (_: unknown, item) => (
        <Button
          size="small"
          type="link"
          disabled={busy && !(running?.kind === 'download' && running.fileId === item.fileId)}
          loading={running?.kind === 'download' && running.fileId === item.fileId}
          onClick={() => {
            void download(item)
          }}
        >
          Geri yükle
        </Button>
      )
    }
  ]

  function renderDrive(): React.JSX.Element | null {
    if (google.status === 'loading')
      return <LoadingState message="Google bağlantısı denetleniyor" />
    if (google.status === 'error') {
      return <ErrorState message={google.message} onRetry={refreshGoogle} />
    }
    if (!googleUsable(google)) {
      return google.data.state === 'unavailable' ? (
        <Alert
          type="warning"
          showIcon
          title="Bu bilgisayarda güvenli saklama kullanılamadığı için Google Drive’dan geri dönülemez. Yedeği dosyadan seçin."
        />
      ) : null
    }
    return (
      <div>
        <Typography.Title level={5} style={{ marginTop: 0 }}>
          Google Drive’dan
        </Typography.Title>
        {!connected ? (
          running?.kind === 'connect' ? (
            <Space orientation="vertical">
              <Typography.Text>{WAITING_TEXT}</Typography.Text>
              <Button
                onClick={() => {
                  void runCancelConnect({ cancelConnect: api.googleCancelConnect })
                }}
              >
                Vazgeç
              </Button>
            </Space>
          ) : (
            <Space orientation="vertical">
              <Typography.Text type="secondary">
                Yedeklerin yüklendiği Google hesabıyla bağlanın; “MHT Yedekleri” klasöründeki
                yedekler listelenir.
              </Typography.Text>
              <Button
                type="primary"
                icon={<CloudDownloadOutlined />}
                disabled={busy}
                onClick={() => {
                  void connect()
                }}
              >
                Google ile bağlan
              </Button>
            </Space>
          )
        ) : (
          renderList()
        )}
      </div>
    )
  }

  function renderList(): React.JSX.Element {
    if (list.status === 'loading') {
      return <LoadingState message="Drive’daki yedekler listeleniyor" />
    }
    if (list.status === 'error') {
      return (
        <ErrorState
          message={list.message}
          onRetry={() => {
            setListKey((n) => n + 1)
          }}
        />
      )
    }
    if (list.status === 'empty') {
      return (
        <EmptyState
          title="Drive’da yedek bulunamadı"
          description={list.folderFound ? EMPTY_FOLDER : EMPTY_NO_FOLDER}
        />
      )
    }
    return (
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Typography.Text type="secondary">En yeni yedek üstte.</Typography.Text>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            disabled={busy}
            onClick={() => {
              setListKey((n) => n + 1)
            }}
          >
            Yenile
          </Button>
        </Space>
        <Table<DriveBackupItem>
          rowKey="fileId"
          size="small"
          columns={columns}
          dataSource={list.items}
          pagination={list.items.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
        />
      </Space>
    )
  }

  return (
    <div>
      {messageHolder}
      <Typography.Paragraph type="secondary">{RESTORE_INTRO}</Typography.Paragraph>
      {actionError ? (
        <Alert type="error" showIcon title={actionError} style={{ marginBottom: 12 }} />
      ) : null}
      {renderDrive()}
      <Divider style={{ margin: '16px 0' }} />
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        Dosyadan
      </Typography.Title>
      <Space orientation="vertical">
        <Typography.Text type="secondary">
          USB bellekte veya bir klasörde duran .db.gz uzantılı MHT yedeğini seçin.
        </Typography.Text>
        <Button
          icon={<FolderOpenOutlined />}
          disabled={busy && running?.kind !== 'pick'}
          loading={running?.kind === 'pick'}
          onClick={() => {
            void pickFile()
          }}
        >
          Dosyadan geri dön
        </Button>
      </Space>
      <div style={{ marginTop: 24 }}>
        <Button disabled={busy} onClick={onBack}>
          Geri
        </Button>
      </div>
      <RestoreConfirmModal
        candidate={candidate}
        running={restoring}
        error={restoreError}
        onConfirm={(c) => {
          void confirmRestore(c)
        }}
        onClose={() => {
          if (!restoring) setCandidate(null)
        }}
      />
    </div>
  )
}
