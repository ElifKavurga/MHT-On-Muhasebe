import { PrinterOutlined } from '@ant-design/icons'
import { Button, Dropdown, message } from 'antd'
import { useState } from 'react'
import type { PrintDocumentRequest } from '@shared/schemas/print'
import { openPreview, savePdf } from './print-actions'

interface PrintButtonProps {
  /** Yazdırılacak belge ve ekrandaki süzgeç. */
  document: PrintDocumentRequest
  disabled?: boolean
}

type PrintChoice = 'preview' | 'pdf'

export const PRINT_CHOICE_LABELS: Record<PrintChoice, string> = {
  preview: 'Önizle ve yazdır',
  pdf: 'PDF olarak kaydet'
}

/**
 * "Yazdır" düğmesi (S7-A1.3): önizleme (Ctrl+P ile yazdır) veya doğrudan PDF. Belge main süreçte,
 * ekrandaki süzgeçle aynı veriden üretilir. Dışa aktar düğmesiyle aynı kalıp.
 */
export function PrintButton({ document, disabled }: PrintButtonProps): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()

  const start = async (choice: PrintChoice): Promise<void> => {
    setRunning(true)
    const result =
      choice === 'preview'
        ? await openPreview(window.api.print, document)
        : await savePdf(window.api.print, document)
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.notice) void messageApi.success(result.notice)
  }

  return (
    <>
      {messageHolder}
      {/* autoFocus: menü açılınca odak menüye geçer; ok tuşları ve Enter ile seçilir (NFR-03). */}
      <Dropdown
        autoFocus
        disabled={disabled || running}
        trigger={['click']}
        menu={{
          items: (Object.keys(PRINT_CHOICE_LABELS) as PrintChoice[]).map((key) => ({
            key,
            label: PRINT_CHOICE_LABELS[key]
          })),
          onClick: ({ key }) => {
            void start(key as PrintChoice)
          }
        }}
      >
        <Button icon={<PrinterOutlined />} loading={running}>
          Yazdır
        </Button>
      </Dropdown>
    </>
  )
}
