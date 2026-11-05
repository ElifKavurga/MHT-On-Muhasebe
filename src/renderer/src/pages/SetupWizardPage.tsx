import { Typography } from 'antd'
import { useState } from 'react'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { Logo } from '@renderer/components/layout/Logo'
import { CompanyInfoStep } from './setup/CompanyInfoStep'
import { RecoveryCodeScreen } from './setup/RecoveryCodeScreen'
import { UserAccountStep } from './setup/UserAccountStep'

const STEP_COUNT = 2

type WizardState =
  { step: 1 } | { step: 2 } | { step: 'done'; username: string; recoveryCode: string }

interface SetupWizardPageProps {
  /** Kurulum bitip kullanıcı "Giriş ekranına git" dediğinde çağrılır. */
  onComplete: () => void
}

/** Kurulum sihirbazı: 1. adım firma bilgileri, 2. adım kullanıcı hesabı, ardından kurtarma kodu. */
export function SetupWizardPage({ onComplete }: SetupWizardPageProps): React.JSX.Element {
  const [state, setState] = useState<WizardState>({ step: 1 })

  return (
    <PanelSurface>
      <div style={{ maxWidth: 560, margin: '32px auto 0' }}>
        <AppPanelCard>
          <div style={{ marginBottom: 16 }}>
            <Logo width={160} />
          </div>
          {state.step === 'done' ? (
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
