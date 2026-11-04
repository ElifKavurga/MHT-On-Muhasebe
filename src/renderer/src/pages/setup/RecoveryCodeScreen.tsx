import { Alert, Button, Checkbox, Space, Typography } from 'antd'
import { useState } from 'react'

interface RecoveryCodeScreenProps {
  username: string
  recoveryCode: string
  onContinue: () => void
}

/** Kurulum tamamlandı ekranı: kurtarma kodu burada yalnızca bir kez gösterilir. */
export function RecoveryCodeScreen({
  username,
  recoveryCode,
  onContinue
}: RecoveryCodeScreenProps): React.JSX.Element {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const [saved, setSaved] = useState(false)

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(recoveryCode)
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Text>
        {username} hesabı oluşturuldu. Parolanızı unutursanız hesabınıza yalnızca kurtarma koduyla
        dönebilirsiniz.
      </Typography.Text>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          background: '#fff',
          border: '1px solid var(--mht-border)',
          borderRadius: 8
        }}
      >
        <Typography.Text
          strong
          data-testid="recovery-code"
          style={{ fontFamily: 'Consolas, monospace', fontSize: 20, letterSpacing: 1 }}
        >
          {recoveryCode}
        </Typography.Text>
        <Button
          onClick={() => {
            void copy()
          }}
        >
          {copied === 'done' ? 'Kopyalandı' : 'Kopyala'}
        </Button>
      </div>
      {copied === 'failed' ? (
        <Alert type="warning" showIcon title="Kod kopyalanamadı. Kodu elle bir yere yazın." />
      ) : null}
      <Alert
        type="warning"
        showIcon
        title="Bu kod bir daha gösterilmez"
        description="Kodu güvenli bir yere yazın veya saklayın. Kaybederseniz parolanızı sıfırlayamazsınız."
      />
      <Checkbox
        checked={saved}
        onChange={(e) => {
          setSaved(e.target.checked)
        }}
      >
        Kurtarma kodunu kaydettim
      </Checkbox>
      <Button type="primary" disabled={!saved} onClick={onContinue}>
        Giriş ekranına git
      </Button>
    </Space>
  )
}
