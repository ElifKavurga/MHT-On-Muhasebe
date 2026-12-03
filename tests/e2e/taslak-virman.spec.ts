import { _electron as electron, expect, test, type Locator, type Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Taslak faturanın sonradan onaylanması ve kasa/banka virmanı, gerçek arayüzden. */

let page: Page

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

async function selectField(label: string, option: string): Promise<void> {
  await formItem(label).locator('.ant-select').click()
  await chooseOption(option)
}

const goTo = (label: string): Promise<void> => page.getByRole('menuitem', { name: label }).click()

async function items<T>(group: string): Promise<T[]> {
  const result = await page.evaluate<{ ok: boolean; data: { items: T[] } }>(
    `window.api.${group}.list({})`
  )
  expect(result.ok, group).toBe(true)
  return result.data.items
}

async function addAccount(name: string, opening: string): Promise<void> {
  await page.getByRole('button', { name: /Yeni kasa\/banka/ }).click()
  await fillField('Hesap adı', name)
  await fillField('Açılış bakiyesi', opening)
  await page.getByRole('button', { name: /^Kaydet/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('taslak sonradan onaylanır, virman iki hesabı birlikte günceller', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-taslak-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  try {
    page = await app.firstWindow()
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Taslak Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', 'taslak')
    await fillField('Parola', 'Taslak-Parola-2026')
    await fillField('Parola tekrarı', 'Taslak-Parola-2026')
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await fillField('Kullanıcı adı', 'taslak')
    await fillField('Parola', 'Taslak-Parola-2026')
    await page.getByRole('button', { name: 'Giriş yap' }).click()

    await goTo('Cariler')
    await page.getByRole('button', { name: 'Yeni cari' }).click()
    await fillField('Ad', 'Tedarik A.Ş.')
    await selectField('Cari türü', 'Tedarikçi')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await goTo('Ürün/stok')
    await page.getByRole('button', { name: /Yeni ürün/ }).click()
    await fillField('Ürün adı', 'Klavye')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await goTo('Faturalar')
    await page
      .locator('main')
      .getByRole('button', { name: /Yeni fatura/ })
      .click()
    await selectField('Fatura türü', 'Alış')
    await page.getByLabel('Cari', { exact: true }).click()
    await chooseOption('Tedarik A.Ş.')
    await page.getByLabel('Ürün', { exact: true }).first().click()
    await chooseOption('Klavye')
    await page.getByLabel('Miktar').first().fill('4')
    await page.getByLabel('Birim fiyat').first().fill('100,00')
    await page.getByRole('button', { name: /Taslak olarak kaydet/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await items('product')).toMatchObject([{ stockQuantity: 0 }])

    // Taslağa tıklayınca form açılır; miktar değiştirilip Ctrl+Enter ile onaylanır.
    await page
      .getByRole('row', { name: /Tedarik A\.Ş\./ })
      .getByText('Tedarik A.Ş.')
      .click()
    await expect(page.getByRole('button', { name: /Kaydet ve onayla/ })).toBeVisible()
    await page.getByLabel('Miktar').first().fill('5')
    await page.getByLabel('Miktar').first().press('Control+Enter')
    await expect(page.getByText(/ALS-\d{4}-0001 numaralı fatura onaylandı/)).toBeVisible()
    expect(await items('invoice')).toMatchObject([{ status: 'ISSUED', grandTotal: 60_000 }])
    expect(await items('product')).toMatchObject([{ stockQuantity: 5 }])
    expect(await items('accountParty')).toMatchObject([{ alacakBakiye: 60_000 }])

    await goTo('Kasa/banka')
    await addAccount('Dükkân kasası', '1.000,00')
    await addAccount('Yedek kasa', '0,00')
    await page.getByRole('button', { name: 'Virman' }).click()
    const form = page.getByRole('dialog')
    await form.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(form).toContainText('Çıkış hesabını seçin')
    await expect(form).toContainText('Tutarı girin')
    await selectField('Kaynak hesap (para çıkar)', 'Dükkân kasası')
    // İki seçim listesi aynı hesapları gösterir; ilki kapanmadan ikincisi açılmasın.
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0)
    await selectField('Hedef hesap (para girer)', 'Yedek kasa')
    await fillField('Tutar', '250,50')
    // Düğmenin yükleniyor simgesi sönerken adı "loading Kaydet" kalabilir.
    await form.getByRole('button', { name: /Kaydet \(/ }).click()
    await expect(page.getByText('Virman kaydedildi')).toBeVisible()
    const accounts = await items<{ name: string; balance: number }>('cashAccount')
    expect(Object.fromEntries(accounts.map((a) => [a.name, a.balance]))).toEqual({
      'Dükkân kasası': 74_950,
      'Yedek kasa': 25_050
    })
    await expect(page.getByRole('row', { name: /Yedek kasa/ })).toContainText('250,50')
  } finally {
    await app.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
