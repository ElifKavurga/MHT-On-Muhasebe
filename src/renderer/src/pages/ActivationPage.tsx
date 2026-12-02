import { Typography } from 'antd'
import { AppPanelCard } from '@renderer/components/AppPanelCard'
import { PanelSurface } from '@renderer/components/PanelSurface'
import { Logo } from '@renderer/components/layout/Logo'
import { LicenseActivationPanel } from '@renderer/components/license/LicenseActivationPanel'
import type { LicenseStatus } from '@shared/schemas/license'

interface ActivationPageProps {
  status: LicenseStatus
  onStatus: (status: LicenseStatus) => void
}

/** Deneme bitip lisans yokken açılan etkinleştirme ekranı (S9-A1.4). */
export function ActivationPage({ status, onStatus }: ActivationPageProps): React.JSX.Element {
  return (
    <PanelSurface>
      <div style={{ maxWidth: 520, margin: '48px auto 0' }}>
        <AppPanelCard>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <Logo variant="stacked" width={110} />
          </div>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            Lisans etkinleştirme
          </Typography.Title>
          <LicenseActivationPanel status={status} onStatus={onStatus} />
        </AppPanelCard>
      </div>
    </PanelSurface>
  )
}
