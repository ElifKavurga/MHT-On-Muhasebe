import { BugOutlined } from '@ant-design/icons'
import { Button, Tooltip } from 'antd'
import { useCallback, useState } from 'react'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { ExpandableModal } from '@renderer/components/common/ExpandableModal'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { ErrorReportForm } from './ErrorReportForm'
import { type ErrorReportLoad, loadErrorReport } from './error-report-model'

const LABEL = 'Hatayı bildir'

/** Üst çubuktaki “Hatayı bildir” düğmesi ve penceresi (FR-67). Her açılışta içerik yeniden okunur. */
export function ErrorReportButton(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [load, setLoad] = useState<ErrorReportLoad>({ status: 'loading' })

  const refresh = useCallback(() => {
    setLoad({ status: 'loading' })
    void loadErrorReport(window.api.errorReport).then(setLoad)
  }, [])

  const close = (): void => {
    setOpen(false)
  }

  return (
    <>
      <Tooltip title={LABEL}>
        <Button
          type="text"
          icon={<BugOutlined />}
          aria-label={LABEL}
          onClick={() => {
            refresh()
            setOpen(true)
          }}
        />
      </Tooltip>
      <ExpandableModal
        open={open}
        title={LABEL}
        width={640}
        centered
        footer={null}
        destroyOnHidden
        mask={{ closable: false }}
        onCancel={close}
      >
        {load.status === 'loading' ? <LoadingState message="Rapor içeriği hazırlanıyor" /> : null}
        {load.status === 'error' ? (
          <ErrorState message="Rapor hazırlanamadı" hint={load.message} onRetry={refresh} />
        ) : null}
        {load.status === 'ready' ? (
          <ErrorReportForm context={load.context} onClose={close} />
        ) : null}
      </ExpandableModal>
    </>
  )
}
