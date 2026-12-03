import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** S9-A3.1: çalışan uygulamada Electron güvenlik kuralları (gezinme, pencere, izin, politika, IPC). */

let app: ElectronApplication
let userDataDir: string

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return env
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-security-'))
  app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
})

test.afterAll(async () => {
  await app.close()
  rmSync(userDataDir, { recursive: true, force: true })
})

test('arayüz yalıtılmış çalışır ve dışarı çıkamaz', async () => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const appUrl = page.url()

  // Sayfa içi kodlar metin olarak verilir: test projesinde tarayıcı (DOM) tipleri yoktur.
  // Node erişimi yok; yalnızca adlandırılmış API var ve IPC kendi sayfasından çalışır.
  const globals = await page.evaluate(`(async () => ({
    require: typeof window.require,
    process: typeof window.process,
    ipcOk: (await window.api.app.getInfo()).ok
  }))()`)
  expect(globals).toEqual({ require: 'undefined', process: 'undefined', ipcOk: true })

  // Yeni pencere açılmaz.
  expect(await page.evaluate(`window.open('https://example.com') === null`)).toBe(true)
  expect(app.windows()).toHaveLength(1)

  // Başka adrese gezinme engellenir.
  await page.evaluate(`window.location.href = 'https://example.com/'`)
  await page.waitForTimeout(1000)
  expect(page.url()).toBe(appUrl)

  // Uzak istek ve satır içi betik içerik politikasına takılır.
  const blocked = await page.evaluate(`(async () => {
    let remote = false
    await fetch('https://example.com/').catch(() => (remote = true))
    const script = document.createElement('script')
    script.textContent = 'window.__satirIci = true'
    document.body.appendChild(script)
    return { remote, inline: !('__satirIci' in window) }
  })()`)
  expect(blocked).toEqual({ remote: true, inline: true })

  // İzinler: panoya yazma dışında hepsi kapalı.
  // Deneme panoyu değiştirir; kullanıcının panosundaki metin sonra geri konur.
  const previousClipboard = await app.evaluate(({ clipboard }) => clipboard.readText())
  await page.bringToFront()
  const permissions = await page.evaluate(`(async () => {
    const location = await navigator.permissions.query({ name: 'geolocation' })
    const write = await navigator.clipboard
      .writeText('mht-pano-denemesi')
      .then(() => 'yazildi')
      .catch((err) => err.name)
    return { location: location.state, write }
  })()`)
  const written = await app.evaluate(({ clipboard }) => clipboard.readText())
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), previousClipboard)
  expect(permissions).toEqual({ location: 'denied', write: 'yazildi' })
  expect(written).toBe('mht-pano-denemesi')

  // Yeniden yükleme çalışır ve uygulama yeniden açılır.
  await page.reload()
  await expect(page.locator('#root')).not.toBeEmpty()
})
