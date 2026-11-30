import { Alert, Button, Space, Typography } from 'antd'
import { useCallback, useState } from 'react'
import {
  BACKUP_NOW_HELP,
  SAVE_TO_FOLDER_HELP,
  runBackupNow,
  runSaveToFolder
} from '@renderer/pages/settings/backup-now-model'

interface BackupTabProps {
  onSaved: (notice: string) => void
}

type Running = 'now' | 'folder' | null

/**
 * Ayarlar > Yedekleme: "Şimdi yedekle" ve "Klasöre kaydet" düğmeleri. Geçici yer; yedek listesi
 * ve durum Yedekleme sayfasında (S5-A2.4) gelecek.
 */
export function BackupTab({ onSaved }: BackupTabProps): React.JSX.Element {
  const [running, setRunning] = useState<Running>(null)
  const [error, setError] = useState<string | null>(null)

  const backupNow = useCallback(async (): Promise<void> => {
    setRunning('now')
    setError(null)
    const result = await runBackupNow(window.api.backup)
    setRunning(null)
    if (result.ok) onSaved(result.notice)
    else setError(result.message)
  }, [onSaved])

  const saveToFolder = useCallback(async (): Promise<void> => {
    setRunning('folder')
    setError(null)
    const result = await runSaveToFolder(window.api.backup)
    setRunning(null)
    if (!result.ok) setError(result.message)
    else if (result.notice) onSaved(result.notice)
  }, [onSaved])

  return (
    <div style={{ maxWidth: 640 }}>
      {error ? <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} /> : null}
      <Space>
        <Button
          type="primary"
          loading={running === 'now'}
          disabled={running === 'folder'}
          onClick={() => {
            void backupNow()
          }}
        >
          {running === 'now' ? 'Yedek alınıyor' : 'Şimdi yedekle'}
        </Button>
        <Button
          loading={running === 'folder'}
          disabled={running === 'now'}
          onClick={() => {
            void saveToFolder()
          }}
        >
          {running === 'folder' ? 'Klasöre kaydediliyor' : 'Klasöre / USB’ye kaydet'}
        </Button>
      </Space>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
        {BACKUP_NOW_HELP}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary" style={{ marginTop: 4 }}>
        {SAVE_TO_FOLDER_HELP}
      </Typography.Paragraph>
    </div>
  )
}
