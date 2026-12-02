import { handleIpc } from '../ipc'
import type { LicenseActions } from './license-actions'

/**
 * Lisans kanalları. Oturumdan önce çalışır (kilitliyken giriş yoktur); her eylem kendi durum
 * koşulunu `LicenseActions` içinde denetler. Tüm kiplerde bir kez kaydedilir.
 */
export function registerLicenseHandlers(actions: LicenseActions): void {
  handleIpc('license:get-status', () => actions.getStatus())
  handleIpc('license:install-text', (request) => actions.installText(request.text))
  handleIpc('license:install-file', () => actions.installFile())
  handleIpc('license:start-demo', () => actions.startDemo())
  handleIpc('license:exit-demo', () => actions.exitDemo())
  handleIpc('license:request', (request) => actions.requestLicense(request.companyTitle))
  handleIpc('license:save-backup', () => actions.saveBackup())
}
