import { Alert, Button, Typography } from 'antd'
import { useCallback, useState } from 'react'
import { BACKUP_NOW_HELP, runBackupNow } from '@renderer/pages/settings/backup-now-model'

interface BackupTabProps {
  onSaved: (notice: string) => void
}

/**
 * Ayarlar > Yedekleme: "Şimdi yedekle" düğmesi. Geçici yer; yedek listesi ve durum
 * Yedekleme sayfasında (S5-A2.4) gelecek.
 */
export function BackupTab({ onSaved }: BackupTabProps): React.JSX.Element {
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const backupNow = useCallback(async (): Promise<void> => {
    setRunning(true)
    setError(null)
    const result = await runBackupNow(window.api.backup)
    setRunning(false)
    if (result.ok) onSaved(result.notice)
    else setError(result.message)
  }, [onSaved])

  return (
    <div style={{ maxWidth: 560 }}>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Button
        type="primary"
        loading={running}
        onClick={() => {
          void backupNow()
        }}
      >
        {running ? 'Yedek alınıyor' : 'Şimdi yedekle'}
      </Button>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
        {BACKUP_NOW_HELP}
      </Typography.Paragraph>
    </div>
  )
}
