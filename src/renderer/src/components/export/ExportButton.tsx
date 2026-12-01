import { DownloadOutlined } from '@ant-design/icons'
import { Button, Dropdown, message } from 'antd'
import { useState } from 'react'
import {
  EXPORT_FORMAT_LABELS,
  type ExportFormat,
  type ExportTarget,
  runExport
} from './export-model'

interface ExportButtonProps {
  /** Dışa aktarılacak liste ve ekrandaki süzgeç (sayfa alanları olmadan). */
  target: ExportTarget
  disabled?: boolean
}

/**
 * "Dışa aktar" düğmesi (S5-A6.4): Excel veya CSV seçilir, kayıt penceresi main süreçte açılır,
 * ekrandaki süzgeçle tüm sayfalar yazılır. Her listeye tek satırla eklenir.
 */
export function ExportButton({ target, disabled }: ExportButtonProps): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()

  const start = async (format: ExportFormat): Promise<void> => {
    setRunning(true)
    const result = await runExport(window.api.export, target, format)
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.notice) void messageApi.success(result.notice)
  }

  return (
    <>
      {messageHolder}
      {/* autoFocus: menü açılınca odak menüye geçer; ok tuşları ve Enter ile biçim seçilir (NFR-03). */}
      <Dropdown
        autoFocus
        disabled={disabled || running}
        trigger={['click']}
        menu={{
          items: (Object.keys(EXPORT_FORMAT_LABELS) as ExportFormat[]).map((format) => ({
            key: format,
            label: EXPORT_FORMAT_LABELS[format]
          })),
          onClick: ({ key }) => {
            void start(key as ExportFormat)
          }
        }}
      >
        <Button icon={<DownloadOutlined />} loading={running}>
          Dışa aktar
        </Button>
      </Dropdown>
    </>
  )
}
