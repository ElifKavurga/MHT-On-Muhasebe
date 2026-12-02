import { useCallback, useEffect, useState } from 'react'
import type { LicenseStatus } from '@shared/schemas/license'

export type LicenseLoad =
  { phase: 'loading' } | { phase: 'error' } | { phase: 'ready'; status: LicenseStatus }

interface UseLicenseStatus {
  load: LicenseLoad
  retry: () => void
  /** Başka yerde (etkinleştirme penceresi) alınan güncel durumu yazar. */
  update: (status: LicenseStatus) => void
}

/** Lisans durumunu açılışta bir kez okur; uygulama açıkken ekran değişimi yapmaz (kilit bir sonraki açılışta). */
export function useLicenseStatus(): UseLicenseStatus {
  const [load, setLoad] = useState<LicenseLoad>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const request = { cancelled: false }
    void (async () => {
      try {
        const result = await window.api.license.getStatus()
        if (request.cancelled) return
        setLoad(result.ok ? { phase: 'ready', status: result.data } : { phase: 'error' })
      } catch {
        if (!request.cancelled) setLoad({ phase: 'error' })
      }
    })()
    return () => {
      request.cancelled = true
    }
  }, [attempt])

  const retry = useCallback(() => {
    setLoad({ phase: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  const update = useCallback((status: LicenseStatus) => {
    setLoad({ phase: 'ready', status })
  }, [])
  return { load, retry, update }
}
