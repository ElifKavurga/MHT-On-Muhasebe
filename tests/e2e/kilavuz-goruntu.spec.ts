import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * S9-A5.1: kullanım kılavuzunun ekran görüntüleri. Yalnızca istenince çalışır; geçici veri klasörü
 * ve örnek veri kullanır, gerçek veri görüntüye girmez.
 *
 *   $env:MHT_KILAVUZ = '1'; npm run test:e2e -- kilavuz-goruntu
 */

const USERNAME = 'ornek'
const PASSWORD = 'Ornek-Parola-2026'
const OUT = resolve('docs/kilavuz/img')

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string

test.skip(process.env['MHT_KILAVUZ'] !== '1', 'yalnızca MHT_KILAVUZ=1 ile')

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = { MHT_ENABLE_DEMO_SEED: '1' }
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

/** Animasyonlar ve bildirimler bitsin diye kısa bekleyip görüntü alır. */
async function shot(name: string): Promise<void> {
  await expect(page.locator('.ant-spin-spinning')).toHaveCount(0)
  await expect(page.locator('.ant-message-notice')).toHaveCount(0)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(OUT, `${name}.png`) })
}

async function goTo(label: string): Promise<void> {
  await page.getByRole('menuitem', { name: label }).click()
}

async function closeDialogs(): Promise<void> {
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

/** Listede verilen metni taşıyan hücreye tıklayıp ayrıntıyı açar. */
async function openRow(text: string): Promise<void> {
  await page.locator('main .ant-table-tbody').getByText(text).first().click()
  await expect(page.getByRole('dialog').first()).toBeVisible()
}

test.beforeAll(async () => {
  mkdirSync(OUT, { recursive: true })
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-kilavuz-'))
  app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800)
  })
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
})

test('kullanım kılavuzu ekran görüntüleri', async () => {
  await expect(page.getByRole('button', { name: 'Yeni kurulum' })).toBeVisible()
  await shot('01-ilk-acilis')

  await page.getByRole('button', { name: 'Yedekten geri dön' }).click()
  await expect(page.getByRole('button', { name: 'Dosyadan geri dön' })).toBeVisible()
  await shot('17-yedekten-donus')
  await page.getByRole('button', { name: 'Geri', exact: true }).click()

  await page.getByRole('button', { name: 'Yeni kurulum' }).click()
  await fillField('Unvan', 'Örnek Kırtasiye')
  await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await fillField('Parola tekrarı', PASSWORD)
  await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
  await page.getByText('Kurtarma kodunu kaydettim').click()
  await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
  await shot('02-giris')
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
  const seeded = await page.evaluate<{ ok: boolean }>('window.api.demo.seedData()')
  expect(seeded.ok).toBe(true)

  await goTo('Cariler')
  await goTo('Özet')
  await shot('03-ozet')

  await goTo('Cariler')
  await shot('04-cariler')
  await openRow('Yılmaz Teknoloji A.Ş.')
  await shot('05-cari-detay')
  await closeDialogs()

  await goTo('Ürün/stok')
  await shot('06-urunler')

  await goTo('Faturalar')
  await shot('07-faturalar')
  await page
    .locator('main')
    .getByRole('button', { name: /Yeni fatura/ })
    .click()
  await shot('08-yeni-fatura')
  await closeDialogs()
  await openRow('SAT-')
  await shot('09-fatura-detay')
  await closeDialogs()

  await goTo('Hızlı satış')
  await page.getByLabel('Ürün ara').click()
  await page.keyboard.type('Klav')
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
    .first()
    .click()
  await shot('10-hizli-satis')
  await page.getByRole('button', { name: 'Ödeme', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Satışı tamamla' })).toBeVisible()
  await shot('11-hizli-satis-odeme')
  await closeDialogs()

  await goTo('Kasa/banka')
  await shot('12-kasa-banka')
  await goTo('Çek/senet')
  await shot('13-cek-senet')
  await goTo('Raporlar')
  await page.getByText('Geçen ay', { exact: true }).click()
  await shot('14-raporlar')
  await goTo('Yedekleme')
  await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
  await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()
  await shot('15-yedekleme')
  await goTo('Ayarlar')
  await shot('16-ayarlar')
})
