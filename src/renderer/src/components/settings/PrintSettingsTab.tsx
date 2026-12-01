import { Alert, Button, Space, Typography } from 'antd'
import { useState } from 'react'
import {
  PRINT_HELP,
  type PrintActionResult,
  TEST_PAGE_REQUEST,
  openPreview,
  savePdf
} from '@renderer/pages/settings/print-settings-model'

interface PrintSettingsTabProps {
  onNotice: (notice: string) => void
}

type Busy = 'preview' | 'pdf' | null

/** Ayarlar > Yazdırma: yazıcı ve PDF kurulumunu deneme sayfasıyla denetler. */
export function PrintSettingsTab({ onNotice }: PrintSettingsTabProps): React.JSX.Element {
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (kind: Exclude<Busy, null>): Promise<void> => {
    setBusy(kind)
    setError(null)
    const result: PrintActionResult =
      kind === 'preview'
        ? await openPreview(window.api.print, TEST_PAGE_REQUEST)
        : await savePdf(window.api.print, TEST_PAGE_REQUEST)
    setBusy(null)
    if (!result.ok) setError(result.message)
    else if (result.notice) onNotice(result.notice)
  }

  return (
    <div style={{ maxWidth: 560 }}>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Typography.Text strong>Deneme sayfası</Typography.Text>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
        {PRINT_HELP}
      </Typography.Paragraph>
      <Space>
        <Button
          type="primary"
          loading={busy === 'preview'}
          disabled={busy !== null}
          onClick={() => {
            void run('preview')
          }}
        >
          Önizle ve yazdır
        </Button>
        <Button
          loading={busy === 'pdf'}
          disabled={busy !== null}
          onClick={() => {
            void run('pdf')
          }}
        >
          PDF olarak kaydet
        </Button>
      </Space>
    </div>
  )
}
