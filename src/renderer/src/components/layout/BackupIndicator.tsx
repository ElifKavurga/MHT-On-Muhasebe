import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CloudOutlined,
  ExclamationCircleOutlined
} from '@ant-design/icons'
import { Button, Tooltip, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import {
  BACKUP_CHANGED_EVENT,
  INDICATOR_REFRESH_MS,
  type IndicatorPart,
  type IndicatorState,
  type IndicatorTone,
  evaluateIndicator,
  indicatorText,
  loadIndicator
} from './backup-indicator-model'

interface BackupIndicatorProps {
  /** Tıklanınca Yedekleme sayfasına gider. */
  onOpen: () => void
}

const ICONS: Record<IndicatorTone, React.JSX.Element> = {
  ok: <CheckCircleOutlined />,
  muted: <CloudOutlined />,
  warning: <ExclamationCircleOutlined />,
  error: <CloseCircleOutlined />
}

const TEXT_TYPE: Record<IndicatorTone, 'success' | 'secondary' | 'danger' | undefined> = {
  ok: 'secondary',
  muted: 'secondary',
  warning: undefined,
  error: 'danger'
}

function PartLine({ part }: { part: IndicatorPart }): React.JSX.Element {
  return (
    <div>
      <div>{part.label}</div>
      {part.reason ? <div style={{ opacity: 0.85, fontSize: 14 }}>{part.reason}</div> : null}
    </div>
  )
}

/**
 * Üst çubukta yedek durumu (S5-A6.2, FR-63): son yerel ve Drive yedeği; uyarı varsa renk + ikon +
 * metin ve ipucunda gerekçe. Dakikada bir, pencere öne gelince ve yedek olaylarında yenilenir.
 */
export function BackupIndicator({ onOpen }: BackupIndicatorProps): React.JSX.Element {
  const [state, setState] = useState<IndicatorState>({ status: 'loading' })
  const [now, setNow] = useState(() => new Date())

  const refresh = useCallback(() => {
    void loadIndicator(window.api.backup).then((next) => {
      setState((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next))
      setNow(new Date())
    })
  }, [])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, INDICATOR_REFRESH_MS)
    window.addEventListener(BACKUP_CHANGED_EVENT, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener(BACKUP_CHANGED_EVENT, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  if (state.status !== 'ready') {
    return (
      <Tooltip
        title={state.status === 'loading' ? 'Yedek durumu yükleniyor' : 'Yedek durumu okunamadı'}
      >
        <Button type="text" aria-label="Yedek durumu" icon={<CloudOutlined />} onClick={onOpen} />
      </Tooltip>
    )
  }

  const view = evaluateIndicator(state.data, now)
  const alerting = view.tone === 'warning' || view.tone === 'error'
  const text = indicatorText(view)

  return (
    <Tooltip
      title={
        <div style={{ display: 'grid', gap: 6 }}>
          <PartLine part={view.local} />
          {view.drive ? <PartLine part={view.drive} /> : null}
          <div style={{ opacity: 0.7, fontSize: 14 }}>Yedekleme sayfası için tıklayın</div>
        </div>
      }
    >
      <Button
        type="text"
        className="mht-backup-indicator"
        aria-label={`Yedek durumu: ${text}`}
        onClick={onOpen}
      >
        <Typography.Text type={TEXT_TYPE[view.tone]} strong={alerting}>
          <span className={view.tone === 'warning' ? 'mht-indicator-icon--warning' : undefined}>
            {ICONS[view.tone]}
          </span>{' '}
          <span className="mht-backup-indicator-text">{text}</span>
        </Typography.Text>
      </Button>
    </Tooltip>
  )
}
