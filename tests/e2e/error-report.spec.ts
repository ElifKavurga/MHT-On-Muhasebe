import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** S9-A2.1: “Hatayı bildir” penceresi; açıklama, birebir önizleme, onay; Gmail izni yokken gönderilmez (S9-A2.3). */

const USERNAME = 'zeta.kullanici'
const PASSWORD = 'Rapor-Parola-2026'

let app: ElectronApplication
let page: Page
let userDataDir: string

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return env
}

function formItem(label: string): Locator {
  return page.locator('.ant-form-item').filter({ has: page.locator(`label[title="${label}"]`) })
}

async function fillField(label: string, value: string): Promise<void> {
  await formItem(label).locator('input, textarea').first().fill(value)
}

async function launch(): Promise<void> {
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

async function login(): Promise<void> {
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
}

test.beforeAll(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-report-'))
})

test.afterAll(() => {
  rmSync(userDataDir, { recursive: true, force: true })
})

test('hata bildirme penceresi önizleme gösterir, onay ister, izinsiz göndermez', async () => {
  await launch()
  await page.getByRole('button', { name: 'Yeni kurulum' }).click()
  await fillField('Unvan', 'Rapor Deneme Ltd.')
  await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await fillField('Parola tekrarı', PASSWORD)
  await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
  await expect(page.getByTestId('recovery-code')).toBeVisible()
  await page.getByText('Kurtarma kodunu kaydettim').click()
  await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
  await login()

  await page.getByRole('button', { name: 'Hatayı bildir' }).click()
  const dialog = page.getByRole('dialog')
  const preview = dialog.getByLabel('Gönderilecek içerik')
  await expect(preview).toContainText('Uygulama sürümü:')
  await expect(preview).toContainText('Kurulum kimliği: MHT-')
  await expect(preview).toContainText('Uygulama başlatıldı')
  await expect(preview).not.toContainText('Rapor Deneme')
  await expect(preview).not.toContainText(USERNAME)

  // Google hesabı bağlı değil (ya da kurulumda kapalı): izin düğmesi çıkmaz, Google'a gidilmez.
  await expect(dialog.getByText(/Gmail ile (göndermek|gönderme)/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Gmail izni ver' })).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Gönder' }).click()
  await expect(dialog.getByText('en az 10 karakterle')).toBeVisible()
  await expect(dialog.getByText('onay kutusunu işaretleyin')).toBeVisible()

  await dialog.getByLabel('Ne oldu?').fill('Yazdırma penceresi açılmadı')
  await expect(preview).toContainText('Yazdırma penceresi açılmadı')
  await dialog.getByRole('checkbox').check()
  await dialog.getByLabel('Ne oldu?').press('Control+Enter')
  await expect(dialog.getByText('Rapor gönderilemedi')).toBeVisible()
  await expect(dialog.getByText('Gmail gönderme izni yok')).toBeVisible()
  await expect(dialog.locator('form').getByRole('button', { name: 'Kapat' })).toBeInViewport()
  await page.screenshot({ path: process.env.MHT_E2E_SHOT ?? join(userDataDir, 'rapor.png') })

  // Yedek yol: kayıt penceresi ana süreçte sahtelenir; dosya önizlemedeki içeriği taşır.
  const reportPath = join(userDataDir, 'rapor.txt')
  await app.evaluate(({ dialog: electronDialog }, filePath) => {
    electronDialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath })
  }, reportPath)
  const shown = await preview.innerText()
  await dialog.getByRole('button', { name: 'Dosyaya kaydet' }).click()
  await expect(dialog.getByText('rapor.txt kaydedildi')).toBeVisible()
  const saved = readFileSync(reportPath, 'utf8').slice(1).replace(/\r\n/g, '\n').trim()
  expect(saved).toBe(shown.replace(/\r\n/g, '\n').trim())
  await expect(dialog.locator('form').getByRole('button', { name: 'Kapat' })).toBeInViewport()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Hatayı bildir' }).click()
  await expect(page.getByRole('dialog').getByLabel('Ne oldu?')).toHaveValue('')
  await app.close()
})
