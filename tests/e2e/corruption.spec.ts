import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * S9-A3.4 (NFR-06): bozuk veritabanıyla açılış. "Kapat" hiçbir şeyi değiştirmez; "Son sağlam yedeği
 * geri yükle" veriyi yedekteki haline döndürür ve bozuk dosyayı saklar.
 *
 * Açılıştaki uyarı penceresi yerel Windows penceresidir; paketsiz sürümde seçim
 * `MHT_TEST_RECOVERY_CHOICE` ile verilir. Uygulama pencere açmadan kapandığı için doğrudan
 * çalıştırılır.
 */

const USERNAME = 'demo'
const PASSWORD = 'Demo-Parola-2026'
const electronPath = createRequire(join(process.cwd(), 'package.json'))('electron') as string

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string

function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return { ...env, ...extra }
}

async function launch(): Promise<void> {
  app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

/** Bu veri klasörüyle açık kalmış Electron süreci varsa kapatır (yeniden başlatma, tek örnek). */
function killLeftovers(): void {
  if (process.platform !== 'win32') return
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${basename(userDataDir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
  ])
}

/** Uygulamayı uyarı penceresine verilecek yanıtla çalıştırır ve kapanmasını bekler. */
function runUntilExit(choice: 'latest' | 'quit'): number | null {
  const result = spawnSync(electronPath, ['.', `--user-data-dir=${userDataDir}`], {
    env: cleanEnv({ MHT_TEST_RECOVERY_CHOICE: choice }),
    stdio: 'ignore',
    timeout: 30_000
  })
  return result.status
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

const dataFiles = (): string[] => readdirSync(userDataDir)

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-corrupt-'))
  await launch()
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  killLeftovers()
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
})

test('bozuk veritabanında uygulama açılmaz, yedekten dönüş veriyi geri getirir', async () => {
  const dbFile = (): string => join(userDataDir, 'mht_local.db')
  const backupDir = join(userDataDir, 'Yedekler')
  const backupNames = (): string[] => readdirSync(backupDir).filter((f) => f.endsWith('.db.gz'))
  let beforeSecond: string[] = []

  await test.step('kurulum, cari, yedek, sonra ikinci cari', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Bozulma Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()
    await addCustomer('Yedekteki Müşteri')
    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
    await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()
    beforeSecond = backupNames()
    await addCustomer('Sonradan Eklenen')
    await app?.close()
    app = null
    killLeftovers()
  })

  // Kapanışta alınan yedek ikinci cariyi de içerir; önceki yedekten dönüşü sınamak için silinir.
  expect(beforeSecond.length).toBeGreaterThan(0)
  for (const name of backupNames()) {
    if (!beforeSecond.includes(name)) rmSync(join(backupDir, name))
  }

  const garbage = Buffer.from('bu bir veritabanı değil '.repeat(500))
  for (const suffix of ['-wal', '-shm']) rmSync(`${dbFile()}${suffix}`, { force: true })
  writeFileSync(dbFile(), garbage)

  await test.step('"Kapat": uygulama kapanır, dosyaya dokunulmaz', () => {
    expect(runUntilExit('quit')).toBe(0)
    expect(readFileSync(dbFile()).equals(garbage)).toBe(true)
    expect(dataFiles().filter((f) => f.startsWith('.restore-') || f.includes('-bozuk-'))).toEqual(
      []
    )
  })

  await test.step('"Son sağlam yedeği geri yükle": bozuk dosya saklanır', () => {
    expect(runUntilExit('latest')).toBe(0)
    killLeftovers()
    const aside = dataFiles().filter((f) => /^mht_local-bozuk-\d{14}\.db$/.test(f))
    expect(aside).toHaveLength(1)
    expect(readFileSync(join(userDataDir, aside[0] ?? '')).equals(garbage)).toBe(true)
  })

  await test.step('yeniden açılış: yedekteki veri ve denetim kaydı', async () => {
    await launch()
    await login()
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByText('Yedekteki Müşteri')).toBeVisible()
    await expect(page.getByText('Sonradan Eklenen')).toHaveCount(0)
    await page.getByRole('menuitem', { name: 'Denetim kaydı' }).click()
    await expect(page.getByText('Yedekten geri yüklendi').first()).toBeVisible()
  })
})
