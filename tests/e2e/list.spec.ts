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
 * S8-A3 ortak liste (Cariler): yatay kaydırma yok (dar pencerede de), satıra tıklayınca ya da Enter ile
 * detay açılır, işlemler sağdaki sabit "⋯" menüsündedir, pasife alma onay ister.
 */

const USERNAME = 'liste'
const PASSWORD = 'Liste-Parola-2026'
const NAME = 'Ahmet Yılmaz - Teknoloji A.Ş.'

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

/** Listenin (tablo gövdesinin) yatay kaydırması var mı? */
async function hasHorizontalScroll(): Promise<boolean> {
  for (const selector of ['.mht-list', '.mht-list .ant-table-content']) {
    const size = await page
      .locator(selector)
      .first()
      .evaluate((el: { scrollWidth: number; clientWidth: number }) => ({
        scroll: el.scrollWidth,
        client: el.clientWidth
      }))
    if (size.scroll > size.client + 1) return true
  }
  return false
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-list-'))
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

test('ortak liste: satır tıklaması, ⋯ menüsü, kaydırma yok', async () => {
  await test.step('kurulum, giriş ve bir cari', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Liste Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await expect(page.getByTestId('recovery-code')).toBeVisible()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByText('Henüz cari kaydı bulunmuyor')).toBeVisible()
    await page.getByRole('button', { name: 'Yeni cari' }).click()
    await fillField('Ad', NAME)
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('row', { name: new RegExp(NAME) })).toBeVisible()
  })

  const closeAllDialogs = async (): Promise<void> => {
    // Kapanmakta olan pencerenin düğmesi tıklanırken kaybolabilir: pencere kalmayana dek denenir.
    await expect(async () => {
      // Odak pencere dışındaysa Esc ulaşmaz; kapatma düğmesi her durumda çalışır.
      if ((await page.getByRole('dialog').count()) > 0) {
        await page.locator('.ant-modal-close:visible').last().click({ timeout: 1_000 })
      }
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
  }

  const row = (): Locator => page.getByRole('row', { name: new RegExp(NAME) })

  await test.step('listede "Detay" düğmesi yok, yatay kaydırma yok', async () => {
    await expect(row().getByRole('button', { name: 'Detay' })).toHaveCount(0)
    expect(await hasHorizontalScroll()).toBe(false)
  })

  await test.step('satıra tıklayınca detay açılır ve satır seçili görünür', async () => {
    await row().getByText(NAME, { exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Net bakiye')
    await expect(page.locator('tr.mht-row--selected')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('odaktaki satırda Enter detayı açar', async () => {
    await row().focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toContainText('Net bakiye')
    await closeAllDialogs()
  })

  await test.step('listede "⋯" menüsü yok; işlemler detaydaki düğmelerdedir', async () => {
    await expect(row().getByRole('button', { name: /için işlemler$/ })).toHaveCount(0)
    await row().getByText(NAME, { exact: true }).click()
    const detail = page.getByRole('dialog')
    for (const name of ['Tahsilat al', 'Ödeme yap', 'Tüm hareketler', 'Düzenle', 'Pasife al']) {
      await expect(detail.getByRole('button', { name })).toBeVisible()
    }
    await expect(detail.getByRole('tab', { name: /Açık faturalar/ })).toHaveCount(0)
    await expect(detail.getByText('Son hareketler')).toBeVisible()
    // Müşteri carisinde satış ve iade faturası vardır; alış faturası tedarikçiye aittir.
    await expect(detail.getByRole('button', { name: 'Satış faturası' })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'İade faturası' })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Alış faturası' })).toHaveCount(0)
    await detail.getByRole('button', { name: 'İade faturası' }).click()
    await expect(page.getByRole('dialog').last()).toContainText('İade edilebilecek fatura yok')
    await page.locator('.ant-modal-close').last().click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await detail.getByRole('button', { name: 'Satış faturası' }).click()
    const invoiceForm = page.getByRole('dialog').last()
    // Cariden açılan faturada tür ve cari kilitlidir: başka cari seçilemez.
    await expect(invoiceForm).toContainText('Yeni satış faturası')
    await expect(invoiceForm).toContainText(NAME)
    await expect(invoiceForm.getByRole('combobox', { name: 'Cari' })).toBeDisabled()
    await page.locator('.ant-modal-close').last().click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await detail.getByRole('button', { name: 'Çek/senet' }).click()
    const chequeForm = page.getByRole('dialog').last()
    await expect(chequeForm).toContainText('Çek/senet ekle')
    await expect(chequeForm).toContainText(NAME)
    await page.locator('.ant-modal-close').last().click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    // Pencere isteğe bağlı tam ekran olur.
    await detail.getByRole('button', { name: 'Pencereyi tam ekran yap' }).click()
    await expect(page.locator('.mht-modal-full')).toHaveCount(1)
    await detail.getByRole('button', { name: 'Pencereyi küçült' }).click()
    await expect(page.locator('.mht-modal-full')).toHaveCount(0)
    await detail.getByRole('button', { name: 'Düzenle' }).click()
    await expect(page.getByRole('dialog').last()).toContainText('Cari düzenle')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(page.getByRole('dialog')).toContainText('Net bakiye')
  })

  await test.step('pasife alma onay ister; vazgeçince kayıt aktif kalır', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Pasife al' }).click()
    const confirm = page.getByRole('dialog').filter({ hasText: 'Cari pasife alınsın mı?' })
    await expect(confirm).toBeVisible()
    await confirm.getByRole('button', { name: 'Vazgeç' }).click()
    await closeAllDialogs()
    await expect(row()).toBeVisible()
  })

  await test.step('pasife alınan cari yeniden aktif edilebilir', async () => {
    await row().getByText(NAME, { exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Pasife al' }).click()
    await page
      .getByRole('dialog')
      .filter({ hasText: 'Cari pasife alınsın mı?' })
      .getByRole('button', { name: 'Pasife al' })
      .click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row()).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Durum' }).click()
    await page.getByTitle('Pasif').click()
    await row().getByText(NAME, { exact: true }).click()
    const detail = page.getByRole('dialog')
    await expect(detail.getByRole('button', { name: 'Satış faturası' })).toHaveCount(0)
    await expect(detail.getByRole('button', { name: 'Pasife al' })).toHaveCount(0)
    await detail.getByRole('button', { name: 'Yeniden aktif et' }).click()
    await expect(detail.getByRole('button', { name: 'Pasife al' })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Satış faturası' })).toBeVisible()
    await closeAllDialogs()
    await page.getByRole('combobox', { name: 'Durum' }).click()
    await page.getByTitle('Aktif').click()
    await expect(row()).toBeVisible()
  })

  await test.step('dar pencerede de yatay kaydırma yok', async () => {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(1000, 700)
    })
    await expect
      .poll(() =>
        app.evaluate(
          ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentSize()[0] ?? 0
        )
      )
      .toBeLessThan(1100)
    expect(await hasHorizontalScroll()).toBe(false)
    await expect(row()).toBeVisible()
  })
})
