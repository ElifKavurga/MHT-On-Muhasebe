import { PanelSurface } from '@renderer/components/PanelSurface'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MainApp } from '@renderer/MainApp'
import { ActivationPage } from '@renderer/pages/ActivationPage'
import { LoginPage } from '@renderer/pages/LoginPage'
import { SetupWizardPage } from '@renderer/pages/SetupWizardPage'
import { resolveEntryScreen } from '@renderer/startup/entry-screen'
import { useEntryState } from '@renderer/startup/useEntryState'
import { useLicenseStatus } from '@renderer/startup/useLicenseStatus'

/** Açılış kapısı: kurulum yoksa sihirbaz, oturum yoksa giriş, oturum varsa ana uygulama. */
export function App(): React.JSX.Element {
  const license = useLicenseStatus()
  const { state, retry, loggedIn, loggedOut } = useEntryState()
  const screen = resolveEntryScreen(state)
  const licenseState = license.load.phase === 'ready' ? license.load.status.state : null

  const logout = async (): Promise<void> => {
    try {
      // Demoda giriş ekranı yoktur (oturum parolasızdır); çıkış demodan çıkmaktır.
      if (licenseState === 'DEMO') {
        await window.api.license.exitDemo()
        return
      }
      const result = await window.api.auth.logout()
      if (result.ok) loggedOut()
    } catch {
      // Oturum kapatılamadıysa kullanıcı uygulamada kalır; yeniden denenebilir.
    }
  }

  // Lisans kapısı: deneme bitmiş ve lisans yoksa kurulum/giriş ekranları açılmaz.
  if (license.load.phase === 'error') {
    return (
      <PanelSurface>
        <div style={{ maxWidth: 520, margin: '96px auto 0' }}>
          <ErrorState
            message="Lisans durumu okunamadı"
            hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın ve günlük dosyasına bakın."
            onRetry={license.retry}
          />
        </div>
      </PanelSurface>
    )
  }
  if (license.load.phase === 'ready' && license.load.status.state === 'LOCKED') {
    return <ActivationPage status={license.load.status} onStatus={license.update} />
  }
  if (license.load.phase === 'loading') {
    return (
      <PanelSurface>
        <LoadingState message="Uygulama başlatılıyor" />
      </PanelSurface>
    )
  }

  switch (screen) {
    case 'setup':
      return <SetupWizardPage onComplete={retry} />
    case 'login':
      return <LoginPage onLoggedIn={loggedIn} />
    case 'main':
      return (
        <MainApp
          username={state.phase === 'ready' ? (state.session?.username ?? '') : ''}
          onLogout={() => {
            void logout()
          }}
        />
      )
    case 'error':
      return (
        <PanelSurface>
          <div style={{ maxWidth: 520, margin: '96px auto 0' }}>
            <ErrorState
              message="Uygulama durumu okunamadı"
              hint="Yeniden deneyin; sorun sürerse uygulamayı kapatıp açın ve günlük dosyasına bakın."
              onRetry={retry}
            />
          </div>
        </PanelSurface>
      )
    case 'loading':
      return (
        <PanelSurface>
          <LoadingState message="Uygulama başlatılıyor" />
        </PanelSurface>
      )
  }
}
