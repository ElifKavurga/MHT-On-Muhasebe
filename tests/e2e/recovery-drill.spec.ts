import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * S9-A4.4 son kurtarma tatbikatının tekrarlanabilir provası: örnek veriyle dolu kurulumun yedeği
 * "USB"ye alınır, bilgisayar kaybolmuş sayılıp veri klasörü tamamen silinir, boş bir kuruluma
 * sihirbazdan geri dönülür. Kaynak ve hedef yedekleri `scripts/db-ozet.mjs` karşılaştırır: cari,
 * stok, kasa, fatura ve tüm iş tablolarının parmak izi aynı olmalıdır.
 *
 * Google Drive'dan indirme ve temiz Windows'a kurulum dosyasıyla kurma burada yoktur; onlar
 * `docs/KURTARMA_TATBIKATI.md` adımlarıyla elle yapılır.
 */

const USERNAME = 'tatbikat'
const PASSWORD = 'Tatbikat-Parola-2026'
const TITLE = 'Tatbikat Deneme Ltd.'

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string
/** "USB bellek": kaynak veri klasörü silindikten sonra da duran yer. */
let usbDir: string

function cleanEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return { ...env, ...extra }
}

async function launch(extra: Record<string, string> = {}): Promise<void> {
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv(extra)
  })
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

/** "Şimdi yedekle" ile alınan yedeği USB klasörüne verilen adla kopyalar. */
async function backupToUsb(name: string): Promise<string> {
  const backupDir = join(userDataDir, 'Yedekler')
  const names = (): string[] =>
    existsSync(backupDir) ? readdirSync(backupDir).filter((f) => f.endsWith('.db.gz')) : []
  const before = new Set(names())
  await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
  await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
  await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()
  const created = names().filter((f) => !before.has(f))
  expect(created).toHaveLength(1)
  const target = join(usbDir, name)
  copyFileSync(join(backupDir, created[0] ?? ''), target)
  return target
}

interface Comparison {
  kaynak: { cariler: unknown[]; tablolar: Record<string, { satır: number }> }
  karşılaştırma: { konu: string; aynı: boolean }[]
}

test.beforeAll(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-drill-'))
  usbDir = mkdtempSync(join(tmpdir(), 'mht-e2e-drill-usb-'))
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  killLeftovers()
  for (const dir of [userDataDir, usbDir]) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})

test('bilgisayar kaybolur, boş kurulum USB yedeğinden tüm veriyi geri getirir', async () => {
  let sourceBackup = ''

  await test.step('kaynak: kurulum ve örnek veri', async () => {
    await launch({ MHT_ENABLE_DEMO_SEED: '1' })
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', TITLE)
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()
    const seeded = await page.evaluate<{ ok: boolean }>('window.api.demo.seedData()')
    expect(seeded.ok).toBe(true)
  })

  await test.step('kaynak: yedek USB’ye, sonra bilgisayar kaybolur', async () => {
    sourceBackup = await backupToUsb('kaynak-yedek.db.gz')
    await app?.close()
    app = null
    killLeftovers()
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-drill-yeni-'))
  })

  const started = Date.now()

  await test.step('yeni kurulum: "Yedekten geri dön" → "Dosyadan geri dön"', async () => {
    await launch()
    await page.getByRole('button', { name: 'Yedekten geri dön' }).click()
    await app?.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
    }, sourceBackup)
    await page.getByRole('button', { name: 'Dosyadan geri dön' }).click()
    const confirm = page.getByRole('dialog')
    await expect(confirm.getByText(basename(sourceBackup)).first()).toBeVisible()
    const exited = new Promise((resolve) => app?.process().once('exit', resolve))
    await confirm.getByRole('button', { name: 'Geri yükle' }).click()
    await expect(page.getByText(/uygulama yeniden başlatılıyor/)).toBeVisible()
    await exited
    app = null
    killLeftovers()
  })

  await test.step('kaynaktaki kullanıcıyla giriş', async () => {
    await launch()
    await login()
    test.info().annotations.push({
      type: 'kurtarma süresi (sn, otomatik)',
      description: String(Math.round((Date.now() - started) / 1000))
    })
  })

  await test.step('iki yedek birebir aynı; unvan ve denetim kaydı yerinde', async () => {
    const targetBackup = await backupToUsb('hedef-yedek.db.gz')
    // Betik fark bulursa 1 ile çıkar ve execFileSync hata fırlatır.
    const result = JSON.parse(
      execFileSync('node', ['scripts/db-ozet.mjs', sourceBackup, targetBackup, '--json'], {
        encoding: 'utf8'
      })
    ) as Comparison
    expect(result.karşılaştırma.filter((r) => !r.aynı)).toEqual([])
    // Boş iki veritabanı da "aynı" çıkardı: örnek verinin gerçekten geldiği denetlenir.
    expect(result.kaynak.cariler.length).toBeGreaterThan(0)
    for (const table of ['Invoice', 'Payment', 'StockMovement', 'CashMovement']) {
      expect(result.kaynak.tablolar[table]?.satır, table).toBeGreaterThan(0)
    }

    const company = await page.evaluate<{ data: unknown }>('window.api.company.get()')
    expect(JSON.stringify(company.data)).toContain(TITLE)
    await page.getByRole('menuitem', { name: 'Denetim kaydı' }).click()
    await expect(page.getByText('Yedekten geri yüklendi').first()).toBeVisible()
  })
})
