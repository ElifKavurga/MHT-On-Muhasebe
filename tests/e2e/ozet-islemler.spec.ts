import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Özet sayfasındaki hızlı işlem düğmeleri: her biri ana sayfadan ayrılmadan kendi formunu açar;
 * "Tahsilat/ödeme ekle" önce işlem türünü ve cariyi sorar.
 */

const PASSWORD = 'Ozet-Parola-2026'
const PARTY = 'Deniz Market'
const PRODUCT = 'Kurşun kalem'
const CASH = 'Dükkân kasası'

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

async function chooseOption(text: string): Promise<void> {
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
    .filter({ hasText: text })
    .first()
    .click()
}

const dialog = (name: string | RegExp): Locator => page.getByRole('dialog', { name })
const heading = (name: string): Locator => page.getByRole('heading', { name, exact: true })
const action = (name: string): Locator =>
  page.getByRole('region', { name: 'Hızlı işlemler' }).getByRole('button', { name })

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-ozet-'))
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app.close()
  rmSync(userDataDir, { recursive: true, force: true })
})

test('özet sayfasındaki hızlı işlemler formu açar', async () => {
  await test.step('kurulum, giriş ve bir kasa', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Özet Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', 'ozet')
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await expect(page.getByTestId('recovery-code')).toBeVisible()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await fillField('Kullanıcı adı', 'ozet')
    await fillField('Parola', PASSWORD)
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await expect(heading('Özet')).toBeVisible()

    await page.getByRole('menuitem', { name: 'Kasa/banka' }).click()
    await page.getByRole('button', { name: /Yeni kasa\/banka/ }).click()
    await fillField('Hesap adı', CASH)
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText(CASH)).toBeVisible()
    await page.getByRole('menuitem', { name: 'Özet' }).click()
  })

  await test.step('cari yokken tahsilat/ödeme boş durum gösterir', async () => {
    await action('Tahsilat/ödeme ekle').click()
    await expect(dialog('Tahsilat/ödeme ekle')).toContainText('Aktif cari yok')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('yeni cari', async () => {
    await action('Yeni cari').click()
    await expect(dialog('Yeni cari')).toBeVisible()
    await fillField('Ad', PARTY)
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(heading('Özet')).toBeVisible()
  })

  await test.step('yeni ürün/stok', async () => {
    await action('Yeni ürün/stok').click()
    await fillField('Ürün adı', PRODUCT)
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(heading('Özet')).toBeVisible()
  })

  await test.step('tahsilat/ödeme: cari seçilmeden ilerlemez, seçilince kaydedilir', async () => {
    await action('Tahsilat/ödeme ekle').click()
    const picker = dialog('Tahsilat/ödeme ekle')
    await picker.getByRole('button', { name: 'Devam et' }).click()
    await expect(picker).toContainText('Cari seçin')
    await picker.getByLabel('Cari').click()
    await page.keyboard.type('deniz')
    await chooseOption(PARTY)
    await picker.getByRole('button', { name: 'Devam et' }).click()
    const form = dialog(`Tahsilat al: ${PARTY}`)
    await expect(form).toBeVisible()
    await formItem('Kasa/banka hesabı').locator('.ant-select').click()
    await chooseOption(CASH)
    await fillField('Tahsil edilen tutar', '125,00')
    await form.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Tahsilat kaydedildi')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('yeni fatura', async () => {
    await action('Yeni fatura').click()
    await expect(dialog('Yeni fatura')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(heading('Özet')).toBeVisible()
  })
})
