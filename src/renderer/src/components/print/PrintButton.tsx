import { PrinterOutlined } from '@ant-design/icons'
import { Button, Dropdown, message } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { PrintDocumentRequest } from '@shared/schemas/print'
import { SHORTCUTS, type PrintShortcut } from '@renderer/shortcuts'
import { openPreview, savePdf } from './print-actions'
import { type PrintTarget, registerPrintTarget } from './print-targets'

interface PrintButtonProps {
  /** Yazdırılacak belge ve ekrandaki süzgeç. */
  document: PrintDocumentRequest
  disabled?: boolean
}

export const PRINT_CHOICE_LABELS: Record<PrintShortcut, string> = {
  preview: `Önizle ve yazdır (${SHORTCUTS.print})`,
  pdf: `PDF olarak kaydet (${SHORTCUTS.printPdf})`
}

/**
 * "Yazdır" düğmesi (S7-A1.3): önizleme (Ctrl+P ile yazdır) veya doğrudan PDF. Belge main süreçte,
 * ekrandaki süzgeçle aynı veriden üretilir. Düğme ekranda durduğu sürece ekran yazdırılabilirdir:
 * Ctrl+P önizlemeyi, Ctrl+Shift+P PDF kaydını başlatır (S7-A1.4, `print-targets.ts`).
 */
export function PrintButton({ document, disabled }: PrintButtonProps): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [messageApi, messageHolder] = message.useMessage()
  const runningRef = useRef(false)

  const start = async (choice: PrintShortcut): Promise<void> => {
    // Düğme ve kısayol aynı anda iki pencere/kayıt penceresi açmasın.
    if (runningRef.current) return
    runningRef.current = true
    setRunning(true)
    const result =
      choice === 'preview'
        ? await openPreview(window.api.print, document)
        : await savePdf(window.api.print, document)
    runningRef.current = false
    setRunning(false)
    if (!result.ok) void messageApi.error(result.message)
    else if (result.notice) void messageApi.success(result.notice)
  }

  // Kayıt bir kez yapılır (sıra korunur); belge ve durum her çizimden sonra güncel tutulur.
  const target = useRef<PrintTarget>({
    document,
    disabled: disabled === true,
    run: () => undefined
  })
  useEffect(() => {
    target.current = {
      document,
      disabled: disabled === true,
      run: (choice) => {
        void start(choice)
      }
    }
  })
  useEffect(() => registerPrintTarget(target), [])

  return (
    <>
      {messageHolder}
      {/* autoFocus: menü açılınca odak menüye geçer; ok tuşları ve Enter ile seçilir (NFR-03). */}
      <Dropdown
        autoFocus
        disabled={disabled || running}
        trigger={['click']}
        menu={{
          items: (Object.keys(PRINT_CHOICE_LABELS) as PrintShortcut[]).map((key) => ({
            key,
            label: PRINT_CHOICE_LABELS[key]
          })),
          onClick: ({ key }) => {
            void start(key as PrintShortcut)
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
