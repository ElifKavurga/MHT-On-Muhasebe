import { Alert, Switch, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import {
  NEGATIVE_STOCK_HELP,
  type NegativeStockState,
  loadNegativeStock,
  saveNegativeStock
} from '@renderer/pages/settings/stock-settings-model'

interface StockSettingsTabProps {
  onSaved: (notice: string) => void
}

/** Ayarlar > Stok: satışta stok yetersizse eksiye düşmeye izin anahtarı. */
export function StockSettingsTab({ onSaved }: StockSettingsTabProps): React.JSX.Element {
  const [state, setState] = useState<NegativeStockState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadNegativeStock(window.api.setting).then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const change = useCallback(
    async (allowed: boolean): Promise<void> => {
      setSaving(true)
      setSaveError(null)
      const result = await saveNegativeStock(window.api.setting, allowed)
      setSaving(false)
      if (result.ok) {
        setState({ status: 'ready', allowed: result.allowed })
        onSaved(result.notice)
      } else {
        setSaveError(result.message)
      }
    },
    [onSaved]
  )

  if (state.status === 'loading') return <LoadingState message="Stok ayarı yükleniyor" />
  if (state.status === 'error') {
    return (
      <ErrorState
        message={state.message}
        hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın."
        onRetry={() => {
          setState({ status: 'loading' })
          setReloadKey((n) => n + 1)
        }}
      />
    )
  }
  return (
    <div style={{ maxWidth: 560 }}>
      {saveError ? (
        <Alert type="error" showIcon title={saveError} style={{ marginBottom: 16 }} />
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Switch
          aria-label="Negatif stok izni"
          checked={state.allowed}
          loading={saving}
          onChange={(checked) => {
            void change(checked)
          }}
        />
        <Typography.Text strong>Negatif stok izni</Typography.Text>
        <Typography.Text type="secondary">{state.allowed ? 'İzin ver' : 'Engelle'}</Typography.Text>
      </div>
      <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
        {NEGATIVE_STOCK_HELP}
      </Typography.Paragraph>
    </div>
  )
}
