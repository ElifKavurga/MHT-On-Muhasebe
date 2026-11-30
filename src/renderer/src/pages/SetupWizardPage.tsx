import { CloudDownloadOutlined, PlusCircleOutlined } from '@ant-design/icons'
import { Button, Space, Typography } from 'antd'
import { useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { Logo } from '@renderer/components/layout/Logo'
import { CompanyInfoStep } from './setup/CompanyInfoStep'
import { RecoveryCodeScreen } from './setup/RecoveryCodeScreen'
import { RestoreFromBackupStep } from './setup/RestoreFromBackupStep'
import { UserAccountStep } from './setup/UserAccountStep'

const STEP_COUNT = 2

type WizardState =
  | { step: 'choose' }
  | { step: 'restore' }
  | { step: 1 }
  | { step: 2 }
  | { step: 'done'; username: string; recoveryCode: string }

interface SetupWizardPageProps {
  /** Kurulum bitip kullanıcı "Giriş ekranına git" dediğinde çağrılır. */
  onComplete: () => void
}

/** İlk ekran: yeni kurulum mu, yedekten geri dönüş mü (S5-A6.1). */
function ChooseStart({
  onNew,
  onRestore
}: {
  onNew: () => void
  onRestore: () => void
}): React.JSX.Element {
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Kuruluma başlayın
      </Typography.Title>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <div>
          <Button type="primary" icon={<PlusCircleOutlined />} onClick={onNew} autoFocus>
            Yeni kurulum
          </Button>
          <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
            Firma bilgilerini ve kullanıcı hesabını girip boş bir kayıtla başlayın.
          </Typography.Paragraph>
        </div>
        <div>
          <Button icon={<CloudDownloadOutlined />} onClick={onRestore}>
            Yedekten geri dön
          </Button>
          <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
            Yeni veya sıfırlanmış bilgisayarda: Google Drive’daki ya da USB/klasördeki yedeği geri
            yükleyin; verileriniz ve kullanıcı hesabınız geri gelir.
          </Typography.Paragraph>
        </div>
      </Space>
    </>
  )
}

/**
 * Kurulum sihirbazı: önce "Yeni kurulum" / "Yedekten geri dön" seçimi. Yeni kurulumda 1. adım firma
 * bilgileri, 2. adım kullanıcı hesabı, ardından kurtarma kodu.
 */
export function SetupWizardPage({ onComplete }: SetupWizardPageProps): React.JSX.Element {
  const [state, setState] = useState<WizardState>({ step: 'choose' })

  return (
    <PanelSurface>
      <div style={{ maxWidth: 560, margin: '32px auto 0' }}>
        <AppPanelCard>
          <div style={{ marginBottom: 16 }}>
            <Logo width={160} />
          </div>
          {state.step === 'choose' ? (
            <ChooseStart
              onNew={() => {
                setState({ step: 1 })
              }}
              onRestore={() => {
                setState({ step: 'restore' })
              }}
            />
          ) : state.step === 'restore' ? (
            <>
              <Typography.Title level={4} style={{ marginTop: 0 }}>
                Yedekten geri dön
              </Typography.Title>
              <RestoreFromBackupStep
                onBack={() => {
                  setState({ step: 'choose' })
                }}
              />
            </>
          ) : state.step === 'done' ? (
            <>
              <Typography.Title level={4} style={{ marginTop: 0 }}>
                Kurulum tamamlandı
              </Typography.Title>
              <RecoveryCodeScreen
                username={state.username}
                recoveryCode={state.recoveryCode}
                onContinue={onComplete}
              />
            </>
          ) : (
            <>
              <Typography.Text type="secondary">
                Adım {state.step} / {STEP_COUNT}
              </Typography.Text>
              <Typography.Title level={4} style={{ marginTop: 0 }}>
                {state.step === 1 ? 'Firma bilgileri' : 'Kullanıcı hesabı'}
              </Typography.Title>
              {state.step === 1 ? (
                <CompanyInfoStep
                  onSaved={() => {
                    setState({ step: 2 })
                  }}
                />
              ) : (
                <UserAccountStep
                  onCreated={({ username, recoveryCode }) => {
                    setState({ step: 'done', username, recoveryCode })
                  }}
                />
              )}
            </>
          )}
        </AppPanelCard>
      </div>
    </PanelSurface>
  )
}
