import { PanelSurface } from '@renderer/components/PanelSurface'
import { ErrorState } from '@renderer/components/common/ErrorState'
import { LoadingState } from '@renderer/components/common/LoadingState'
import { MainApp } from '@renderer/MainApp'
import { LoginPage } from '@renderer/pages/LoginPage'
import { SetupWizardPage } from '@renderer/pages/SetupWizardPage'
import { resolveEntryScreen } from '@renderer/startup/entry-screen'
import { useEntryState } from '@renderer/startup/useEntryState'

/** Açılış kapısı: kurulum yoksa sihirbaz, oturum yoksa giriş, oturum varsa ana uygulama. */
export function App(): React.JSX.Element {
  const { state, retry, loggedIn, loggedOut } = useEntryState()
  const screen = resolveEntryScreen(state)

  const logout = async (): Promise<void> => {
    try {
      const result = await window.api.auth.logout()
      if (result.ok) loggedOut()
    } catch {
      // Oturum kapatılamadıysa kullanıcı uygulamada kalır; yeniden denenebilir.
    }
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
