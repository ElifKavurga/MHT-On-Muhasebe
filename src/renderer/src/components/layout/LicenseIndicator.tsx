import { KeyOutlined } from '@ant-design/icons'
import { Button, Modal, Tooltip } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { LicenseActivationPanel } from '@renderer/components/license/LicenseActivationPanel'
import { licenseChip } from '@renderer/components/license/license-model'
import type { LicenseStatus } from '@shared/schemas/license'

const REFRESH_MS = 10 * 60 * 1000

/**
 * Üst çubukta deneme/demo etiketi (S9-A1.4). Lisanslı kurulumda ve geliştirmede görünmez.
 * Tıklanınca etkinleştirme penceresi açılır; süre dolsa da çalışan uygulama kapatılmaz,
 * etkinleştirme bir sonraki açılışta istenir.
 */
export function LicenseIndicator(): React.JSX.Element | null {
  const [status, setStatus] = useState<LicenseStatus | null>(null)
  const [open, setOpen] = useState(false)

  const refresh = useCallback(() => {
    void window.api.license
      .getStatus()
      .then((result) => {
        if (result.ok) setStatus(result.data)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  const chip = status ? licenseChip(status) : null
  if (!status || !chip) return null

  return (
    <>
      <Tooltip title={chip.hint}>
        <Button
          type="text"
          icon={<KeyOutlined />}
          danger={chip.tone === 'error'}
          aria-label={chip.text}
          onClick={() => {
            setOpen(true)
          }}
        >
          {chip.text}
        </Button>
      </Tooltip>
      <Modal
        open={open}
        title="Lisans"
        footer={null}
        destroyOnHidden
        onCancel={() => {
          setOpen(false)
        }}
      >
        <LicenseActivationPanel
          status={status}
          onStatus={(next) => {
            setStatus(next)
            setOpen(false)
          }}
        />
      </Modal>
    </>
  )
}
