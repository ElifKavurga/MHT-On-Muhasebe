import { CloudOutlined } from '@ant-design/icons'
import { Alert, Button, Popconfirm, Space, Spin, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  DISCONNECT_CONFIRM,
  type GoogleLoadState,
  WAITING_TEXT,
  describeGoogle,
  loadGoogleStatus,
  runCancelConnect,
  runConnect,
  runDisconnect
} from '@renderer/pages/backups/google-model'
import { formatDateTime } from '@shared/utils/date'

interface GoogleDriveSectionProps {
  onNotice: (notice: string) => void
}

type Busy = 'connecting' | 'disconnecting' | null

/**
 * Yedekleme sayfasındaki Google Drive bölümü: bağlantı durumu (renk + metin + ikon), bağlan,
 * bağlanırken vazgeç ve onaylı bağlantıyı kesme.
 */
export function GoogleDriveSection({ onNotice }: GoogleDriveSectionProps): React.JSX.Element {
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<{ key: number; state: GoogleLoadState } | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)

  const state: GoogleLoadState = loaded?.key === reloadKey ? loaded.state : { status: 'loading' }

  useEffect(() => {
    let cancelled = false
    void loadGoogleStatus(window.api.google).then((next) => {
      if (!cancelled) setLoaded({ key: reloadKey, state: next })
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1)
  }, [])

  const connect = useCallback(async (): Promise<void> => {
    setBusy('connecting')
    setError(null)
    const result = await runConnect(window.api.google)
    setBusy(null)
    if (!result.ok) setError(result.message)
    else if (result.notice) onNotice(result.notice)
    reload()
  }, [onNotice, reload])

  const disconnect = useCallback(async (): Promise<void> => {
    setBusy('disconnecting')
    setError(null)
    const result = await runDisconnect(window.api.google)
    setBusy(null)
    if (!result.ok) setError(result.message)
    else if (result.notice) onNotice(result.notice)
    reload()
  }, [onNotice, reload])

  let body: React.JSX.Element
  if (state.status === 'loading') {
    body = <LoadingState message="Google bağlantı durumu okunuyor" />
  } else if (state.status === 'error') {
    body = <ErrorState message={state.message} onRetry={reload} />
  } else if (busy === 'connecting') {
    body = (
      <Alert
        type="info"
        showIcon
        icon={<Spin size="small" />}
        title="Google girişi bekleniyor"
        description={WAITING_TEXT}
        action={
          <Button
            size="small"
            onClick={() => {
              void runCancelConnect(window.api.google)
            }}
          >
            Vazgeç
          </Button>
        }
      />
    )
  } else {
    const summary = describeGoogle(state.data, formatDateTime)
    const actions = (
      <Space>
        {summary.actions.includes('connect') || summary.actions.includes('reconnect') ? (
          <Button
            type="primary"
            size="small"
            onClick={() => {
              void connect()
            }}
          >
            {summary.actions.includes('reconnect') ? 'Yeniden bağlan' : 'Google hesabını bağla'}
          </Button>
        ) : null}
        {summary.actions.includes('disconnect') ? (
          <Popconfirm
            title="Google bağlantısı kesilsin mi?"
            description={<div style={{ maxWidth: 320 }}>{DISCONNECT_CONFIRM}</div>}
            okText="Bağlantıyı kes"
            cancelText="Vazgeç"
            okButtonProps={{ danger: true }}
            onConfirm={() => {
              void disconnect()
            }}
          >
            <Button size="small" loading={busy === 'disconnecting'}>
              Bağlantıyı kes
            </Button>
          </Popconfirm>
        ) : null}
      </Space>
    )
    body = (
      <Alert
        type={summary.tone}
        showIcon
        title={summary.title}
        description={summary.detail}
        action={summary.actions.length > 0 ? actions : undefined}
      />
    )
  }

  return (
    <section aria-label="Google Drive">
      <Typography.Text strong style={{ display: 'block', marginBottom: 6 }}>
        <CloudOutlined /> Google Drive
      </Typography.Text>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 8 }} /> : null}
      {body}
    </section>
  )
}
