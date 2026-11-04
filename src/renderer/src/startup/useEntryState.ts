import { useCallback, useEffect, useState } from 'react'
import type { SessionInfo } from '@shared/schemas/auth'
import { type EntryState, toEntryState } from './entry-screen'

interface UseEntryState {
  state: EntryState
  /** Durumu yeniden okur (hata sonrası veya kurulum bittiğinde). */
  retry: () => void
  loggedIn: (session: SessionInfo) => void
  loggedOut: () => void
}

/** Açılışta kurulum ve oturum durumunu preload API'sinden okur; giriş/çıkışta durumu günceller. */
export function useEntryState(): UseEntryState {
  const [state, setState] = useState<EntryState>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = { cancelled: false }
    void (async () => {
      try {
        const setup = await window.api.auth.checkSetupStatus()
        const auth =
          setup.ok && setup.data.isSetupComplete ? await window.api.auth.getStatus() : null
        if (!request.cancelled) setState(toEntryState(setup, auth))
      } catch {
        if (!request.cancelled) setState({ phase: 'error' })
      }
    })()
    return () => {
      request.cancelled = true
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ phase: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  const loggedIn = useCallback((session: SessionInfo) => {
    setState({ phase: 'ready', isSetupComplete: true, session })
  }, [])
  const loggedOut = useCallback(() => {
    setState({ phase: 'ready', isSetupComplete: true, session: null })
  }, [])

  return { state, retry, loggedIn, loggedOut }
}
