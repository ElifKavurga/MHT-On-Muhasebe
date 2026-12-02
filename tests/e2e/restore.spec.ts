import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * S5-A3.4 yedek-geri yükleme senaryosu: kurulum -> cari -> elle yedek -> ikinci cari ->
 * bozuk dosya reddedilir -> yedek geri yüklenir -> uygulama kapanır -> yeniden açılışta
 * yedekten sonra eklenen cari yok, geri yükleme öncesi yedeği listede.
 *
 * S5-A6.1: aynı yedek, yeni ve boş bir kurulumda sihirbazdan "Yedekten geri dön" → "Dosyadan
 * geri dön" ile geri yüklenir; yeniden açılışta giriş ekranı yedekteki kullanıcıyla açılır.
 *
 * Not: Playwright'ın başlattığı Electron'da `app.relaunch` yeni süreç açmaz; test bu yüzden
 * uygulamayı aynı veri klasörüyle kendisi yeniden açar. Yeniden başlatmanın kendisi normal
 * başlatmayla elle doğrulandı (S5-A3.3).
 */

const USERNAME = 'demo'
const PASSWORD = 'Demo-Parola-2026'

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string
/** Testte ek oluşturulan klasör/dosyalar (temiz kurulum, USB kopyası); sonda silinir. */
const extraDirs: string[] = []

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return env
}

async function launch(): Promise<void> {
  app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

/** Bu veri klasörüyle açık kalmış Electron süreci varsa kapatır (tek örnek kilidi için). */
function killLeftovers(): void {
  if (process.platform !== 'win32') return
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${basename(userDataDir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
  ])
}

function formItem(label: string): Locator {
  return page.locator('.ant-form-item').filter({ has: page.locator(`label[title="${label}"]`) })
}

async function fillField(label: string, value: string): Promise<void> {
  await formItem(label).locator('input, textarea').first().fill(value)
}

async function login(): Promise<void> {
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
}

async function addCustomer(name: string): Promise<void> {
  await page.getByRole('menuitem', { name: 'Cariler' }).click()
  await page.getByRole('button', { name: 'Yeni cari' }).click()
  await fillField('Ad', name)
  await page.getByRole('button', { name: /^Kaydet/ }).click()
  await expect(page.getByText(name)).toBeVisible()
}

/** Main süreçteki dosya/klasör penceresini verilen yolu seçmiş gibi yapar. */
async function pickPath(path: string): Promise<void> {
  if (!app) throw new Error('uygulama açık değil')
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [p] })
  }, path)
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-restore-'))
  await launch()
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  killLeftovers()
  rmSync(userDataDir, { recursive: true, force: true })
  for (const p of extraDirs) rmSync(p, { recursive: true, force: true })
})

test('yedek alınır, bozuk dosya reddedilir, geri yükleme veriyi yedekteki haline döndürür', async () => {
  await test.step('kurulum ve giriş', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Yedek Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()
  })

  await test.step('cari ekle ve elle yedek al', async () => {
    await addCustomer('Yedekteki Müşteri')
    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
    await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()
    await expect(page.getByText(/Son yerel yedek/)).toBeVisible()
  })

  await test.step('yedekten sonra ikinci cari', async () => {
    await addCustomer('Sonradan Eklenen')
  })

  await test.step('bozuk dosya reddedilir, veri değişmez', async () => {
    const broken = join(userDataDir, 'bozuk.db.gz')
    writeFileSync(broken, 'bu bir yedek değil')
    await pickPath(broken)
    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await page.getByRole('button', { name: 'Dosyadan geri yükle' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(/kayıtlı değil/).first()).toBeVisible()
    await dialog.getByRole('button', { name: 'Geri yükle' }).click()
    await expect(dialog.getByText(/Yedek reddedildi/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByText('Sonradan Eklenen')).toBeVisible()
  })

  await test.step('yedeği geri yükle; uygulama kapanır', async () => {
    if (!app) throw new Error('uygulama açık değil')
    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await page
      .getByRole('button', { name: /için işlemler$/ })
      .first()
      .click()
    await page.getByRole('menuitem', { name: 'Geri yükle' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Elle')).toBeVisible()
    const exited = new Promise((resolve) => app?.process().once('exit', resolve))
    await dialog.getByRole('button', { name: 'Geri yükle' }).click()
    await expect(page.getByText(/uygulama yeniden başlatılıyor/)).toBeVisible()
    await exited
    app = null
    killLeftovers()
  })

  await test.step('yeniden açılış: veri yedekteki halinde', async () => {
    await launch()
    await login()
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByText('Yedekteki Müşteri')).toBeVisible()
    await expect(page.getByText('Sonradan Eklenen')).toHaveCount(0)

    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await expect(page.getByText('Geri yükleme öncesi')).toBeVisible()
  })

  await test.step('denetim kaydında geri yükleme var', async () => {
    await page.getByRole('menuitem', { name: 'Denetim kaydı' }).click()
    await expect(page.getByText('Yedekten geri yüklendi').first()).toBeVisible()
  })

  await test.step('temiz kurulumda "Yedekten geri dön" → "Dosyadan geri dön"', async () => {
    // İlk veri klasöründeki elle yedek (USB'ye kopyalanmış gibi) yeni, boş bir kuruluma geri yüklenir.
    const backupDir = join(userDataDir, 'Yedekler')
    const manual = readdirSync(backupDir)
      .filter((f) => /^mht-.*\.db\.gz$/.test(f))
      .sort()[0]
    if (!manual) throw new Error('yedek dosyası yok')
    const usbCopy = join(tmpdir(), `mht-e2e-usb-${String(Date.now())}.db.gz`)
    copyFileSync(join(backupDir, manual), usbCopy)
    extraDirs.push(usbCopy)

    await app?.close()
    killLeftovers()
    // İlk veri klasörü de sonda silinsin; userDataDir artık yeni kurulumu gösterir.
    extraDirs.push(userDataDir)
    userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-fresh-'))
    await launch()

    await page.getByRole('button', { name: 'Yedekten geri dön' }).click()
    await expect(page.getByRole('button', { name: 'Dosyadan geri dön' })).toBeVisible()
    await pickPath(usbCopy)
    await page.getByRole('button', { name: 'Dosyadan geri dön' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(basename(usbCopy)).first()).toBeVisible()
    const exited = new Promise((resolve) => app?.process().once('exit', resolve))
    await dialog.getByRole('button', { name: 'Geri yükle' }).click()
    await expect(page.getByText(/uygulama yeniden başlatılıyor/)).toBeVisible()
    await exited
    app = null
    killLeftovers()

    // Yeniden açılışta kurulum sihirbazı değil giriş ekranı gelir; yedekteki kullanıcıyla girilir.
    await launch()
    await login()
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByText('Yedekteki Müşteri')).toBeVisible()
  })
})
