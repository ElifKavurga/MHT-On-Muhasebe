import { Button, Flex, Typography } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadGoogleStatus, runCancelConnect } from '@renderer/pages/backups/google-model'
import {
  type MailPermissionView,
  mailPermissionView,
  requestMailPermission
} from './mail-permission-model'

/** “Hatayı bildir” penceresinde Gmail gönderme izni (S9-A2.2). İzin istenmeden Google'a gidilmez. */
export function MailPermission(): React.JSX.Element {
  const [view, setView] = useState<MailPermissionView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const waitingRef = useRef(false)

  const refresh = useCallback(() => {
    void loadGoogleStatus(window.api.google).then((state) => {
      if (state.status === 'ready') setView(mailPermissionView(state.data))
      else if (state.status === 'error') setError(state.message)
    })
  }, [])

  useEffect(() => {
    refresh()
    // Pencere onay beklerken kapanırsa süren Google girişi bırakılmaz.
    return () => {
      if (waitingRef.current) void runCancelConnect(window.api.google)
    }
  }, [refresh])

  const ask = async (): Promise<void> => {
    setError(null)
    setWaiting(true)
    waitingRef.current = true
    const result = await requestMailPermission(window.api.google)
    waitingRef.current = false
    setWaiting(false)
    if (!result.ok) setError(result.message)
    refresh()
  }

  return (
    <div className="mht-error-report-mail" aria-live="polite">
      <Typography.Text type="secondary">
        {waiting
          ? 'Tarayıcıda Google onayını tamamlayın.'
          : (view?.text ?? (error ? '' : 'Google durumu okunuyor'))}
      </Typography.Text>
      {error ? <Typography.Text type="danger">{error}</Typography.Text> : null}
      {view?.kind === 'can-ask' || waiting ? (
        <Flex gap={8}>
          <Button size="small" loading={waiting} onClick={() => void ask()}>
            Gmail izni ver
          </Button>
          {waiting ? (
            <Button size="small" onClick={() => void runCancelConnect(window.api.google)}>
              Vazgeç
            </Button>
          ) : null}
        </Flex>
      ) : null}
    </div>
  )
}
