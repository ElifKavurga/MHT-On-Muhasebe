import { useEffect, useRef } from 'react'
import { registerNewRecordTarget } from './new-record-target'

/** Ekranın "yeni kayıt" işlemini Ctrl+N'ye bağlar; `enabled` yanlışken kayıt yapılmaz. */
export function useNewRecordShortcut(open: () => void, enabled = true): void {
  const target = useRef({ open })
  useEffect(() => {
    target.current = { open }
  })
  useEffect(() => {
    if (!enabled) return
    return registerNewRecordTarget(target)
  }, [enabled])
}
