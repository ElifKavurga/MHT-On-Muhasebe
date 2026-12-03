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
import { EMPTY_ACCOUNT_PARTY_FORM } from '../../src/shared/schemas/account-party'

/**
 * FR-71 kısayolları (Ctrl+K arama, Ctrl+N, Ctrl+1..9, F1) ve hızlı satış sepetinin 1280 px
 * genişlikte yatay kaydırmasız, kesik sütunsuz görünmesi.
 */

const PASSWORD = 'Kisayol-Parola-2026'
const PARTY = 'Zeynep Kırtasiye'
const PRODUCT = 'Çizgili defter A4 80 yaprak spiralli sert kapak'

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

const dialog = (name: string): Locator => page.getByRole('dialog', { name })
const heading = (name: string): Locator => page.getByRole('heading', { name, exact: true })

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-shortcuts-'))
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

test('kısayollar, genel arama, yardım ve 1280 px hızlı satış', async () => {
  await test.step('kurulum, giriş, bir cari ve stoksuz bir ürün', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Kısayol Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', 'kisayol')
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await expect(page.getByTestId('recovery-code')).toBeVisible()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await fillField('Kullanıcı adı', 'kisayol')
    await fillField('Parola', PASSWORD)
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await expect(heading('Özet')).toBeVisible()

    // Sayfa içinde preload API'siyle örnek kayıtlar; e2e tiplerinde DOM olmadığından metin olarak.
    const party = { ...EMPTY_ACCOUNT_PARTY_FORM, name: PARTY }
    const product = {
      name: PRODUCT,
      code: 'DEF-A4',
      barcode: '8690000000017',
      unit: 'Adet',
      vatRate: 20,
      purchasePrice: 5000000,
      salePrice: 123456789
    }
    const made = await page.evaluate<string[]>(`Promise.all([
      window.api.accountParty.create(${JSON.stringify(party)}),
      window.api.product.create(${JSON.stringify(product)})
    ]).then((results) => results.map((r) => (r.ok ? '' : r.message)))`)
    expect(made).toEqual(['', ''])
  })

  await test.step('Ctrl+1..9 sayfa değiştirir; sayfasız yerde Ctrl+N bilgi verir', async () => {
    await page.keyboard.press('Control+n')
    await expect(page.getByText('Bu ekranda yeni kayıt açılmaz')).toBeVisible()
    await page.keyboard.press('Control+2')
    await expect(heading('Cariler')).toBeVisible()
    await page.keyboard.press('Control+5')
    await expect(heading('Ürün/stok')).toBeVisible()
  })

  await test.step('Ctrl+N açık listede formu açar; pencere açıkken sayfa değişmez', async () => {
    await page.keyboard.press('Control+2')
    await expect(heading('Cariler')).toBeVisible()
    await page.keyboard.press('Control+n')
    await expect(dialog('Yeni cari')).toBeVisible()
    await page.keyboard.press('Control+3')
    await page.keyboard.press('Control+k')
    await expect(dialog('Yeni cari')).toBeVisible()
    await expect(dialog('Ara')).toHaveCount(0)
    await page.keyboard.press('Escape')
    // Kapanış animasyonu bitene kadar pencere açık sayılır.
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('yan menüdeki "Yeni fatura" formu açar; kayıt listeye düşer', async () => {
    const choose = (text: string): Promise<void> =>
      page
        .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
        .filter({ hasText: text })
        .first()
        .click()
    await page.getByRole('complementary').getByRole('button', { name: 'Yeni fatura' }).click()
    await expect(dialog('Yeni fatura')).toBeVisible()
    await page.getByLabel('Cari', { exact: true }).click()
    await choose(PARTY)
    await page.getByLabel('Ürün', { exact: true }).first().click()
    await choose(PRODUCT)
    await page.keyboard.press('Control+s')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(heading('Faturalar')).toBeVisible()
    await expect(page.getByRole('row', { name: new RegExp(PARTY) })).toContainText('Taslak')
  })

  await test.step('Ctrl+K cariyi bulur, Enter ayrıntıyı açar', async () => {
    await page.keyboard.press('Control+k')
    await expect(dialog('Ara')).toBeVisible()
    await page.keyboard.type('zeynep')
    // Taslak faturanın sonucu da cari adını taşır; cari sonucu türüyle ayrılır ve ilk sıradadır.
    await expect(page.getByRole('option', { name: `${PARTY} Müşteri` })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(dialog(`Cari detayı: ${PARTY}`)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('üst arama kutusu paleti açar; ok tuşuyla sayfaya gidilir', async () => {
    await page.getByRole('button', { name: 'Ara (Ctrl+K)' }).click()
    await page.keyboard.type('rapor')
    await expect(page.getByRole('option', { name: 'Raporlar' })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(heading('Raporlar')).toBeVisible()
  })

  await test.step('F1 yardım penceresi', async () => {
    await page.keyboard.press('F1')
    await expect(dialog('Kısayollar ve yardım')).toContainText('Ctrl+K')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  await test.step('1280 px: sepette yatay kaydırma ve kesik sütun yok', async () => {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 720)
    })
    await page.keyboard.press('Control+4')
    await expect(heading('Hızlı satış')).toBeVisible()
    await page.locator('#quick-sale-barcode').fill('8690000000017')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Stokta 0 var')).toBeVisible()
    // `cells`: kart dışına taşan hücre; `clipped`: içeriği kırpılan hücre (ürün adı bilerek "…" ile kısalır).
    const overflow = await page.evaluate<{
      window: number
      table: number
      cells: number
      clipped: number
    }>(`(() => {
      const table = document.querySelector('.ant-table')
      const card = table.closest('.ant-card') ?? table.parentElement
      const right = card.getBoundingClientRect().right
      const cells = Array.from(table.querySelectorAll('th, td'))
      return {
        window: window.innerWidth,
        table: table.querySelector('table').scrollWidth - card.clientWidth,
        cells: cells.filter((c) => c.getBoundingClientRect().right > right + 1).length,
        clipped: cells.filter(
          (c) => !c.querySelector('.mht-cart-name') && c.scrollWidth > c.clientWidth + 1
        ).length
      }
    })()`)
    expect(overflow.window).toBeLessThanOrEqual(1280)
    expect(overflow.table).toBeLessThanOrEqual(1)
    expect(overflow.cells).toBe(0)
    expect(overflow.clipped).toBe(0)
    await page.keyboard.press('Control+k')
    await page.keyboard.type('defter')
    await expect(page.getByRole('option', { name: 'DEF-A4' })).toBeVisible()
  })
})
