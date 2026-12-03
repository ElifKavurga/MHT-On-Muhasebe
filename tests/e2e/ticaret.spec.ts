import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * S9-A4.2: alış, satış, tahsilat, ödeme, satış ve alış iadesi, fatura iptali, yedek ve geri yükleme.
 * İşlemler gerçek arayüzden yapılır; her adımdan sonra stok, cari, kasa ve fatura kalanları birlikte
 * denetlenir. Yedekten dönüşte bu rakamların tamamı yedek anındakiyle aynı olmalıdır.
 *
 * Tutarlar: alış 20 x 400 + %20 = 9.600; satış 5 x 650 + %20 = 3.900.
 */

const USERNAME = 'ticaret'
const PASSWORD = 'Ticaret-Parola-2026'
const CUSTOMER = 'Müşteri Mavi Ltd.'
const SUPPLIER = 'Tedarik Lacivert A.Ş.'
const PRODUCT = 'Klavye'
const CASH = 'Dükkân kasası'

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string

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

async function goTo(label: string): Promise<void> {
  await page.getByRole('menuitem', { name: label }).click()
}

/** Açık pencereleri Esc ile kapatır (kapanış animasyonunda ilk tuş kaybolabilir). */
async function closeDialogs(): Promise<void> {
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

async function login(): Promise<void> {
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
}

async function addParty(name: string, type?: string): Promise<void> {
  await goTo('Cariler')
  await page.getByRole('button', { name: 'Yeni cari' }).click()
  await fillField('Ad', name)
  if (type) await selectField('Cari türü', type)
  await page.getByRole('button', { name: /^Kaydet/ }).click()
  await expect(page.getByRole('row', { name: new RegExp(name) })).toBeVisible()
}

async function newInvoice(
  type: 'Satış' | 'Alış',
  party: string,
  quantity: number,
  unitPrice: string
): Promise<void> {
  await goTo('Faturalar')
  await page
    .locator('main')
    .getByRole('button', { name: /Yeni fatura/ })
    .click()
  if (type === 'Alış') await selectField('Fatura türü', type)
  await page.getByLabel('Cari', { exact: true }).click()
  await chooseOption(party)
  await page.getByLabel('Ürün', { exact: true }).first().click()
  await chooseOption(PRODUCT)
  await page.getByLabel('Miktar').first().fill(String(quantity))
  await page.getByLabel('Birim fiyat').first().fill(unitPrice)
  await page.getByRole('button', { name: /Kaydet ve onayla/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

/** Faturalar listesinde numarasıyla satıra tıklayıp ayrıntıyı açar. */
async function openInvoice(number: string): Promise<Locator> {
  await goTo('Faturalar')
  await page
    .getByRole('row', { name: new RegExp(number) })
    .getByText(number)
    .click()
  const detail = page.getByRole('dialog').first()
  await expect(detail).toContainText(number)
  return detail
}

/** Açık fatura ayrıntısından tahsilat ya da ödeme formu. */
async function payFromDetail(detail: Locator, action: string, amount: string): Promise<Locator> {
  await detail.getByRole('button', { name: action }).click()
  const form = page.getByRole('dialog').last()
  await expect(form).toContainText(`${action}:`)
  await selectField('Kasa/banka hesabı', CASH)
  await fillField(action === 'Tahsilat al' ? 'Tahsil edilen tutar' : 'Ödenen tutar', amount)
  await form.getByRole('button', { name: /^Kaydet/ }).click()
  return form
}

async function returnFromDetail(detail: Locator, quantity: number): Promise<void> {
  await detail.getByRole('button', { name: 'İade faturası kes' }).click()
  const form = page.getByRole('dialog').last()
  const field = form.getByLabel(`${PRODUCT} iade miktarı`)
  await field.fill(String(quantity))
  await field.blur()
  await form.getByRole('button', { name: 'İade faturasını oluştur' }).click()
  await expect(page.getByText(/İade faturası kesildi: /)).toBeVisible()
}

interface InvoiceRow {
  invoiceNumber: string | null
  status: string
  grandTotal: number
  remainingAmount: number | null
}

interface Figures {
  stock: number
  /** Cari net bakiyesi (kuruş): artı cari bize borçlu, eksi biz borçluyuz. */
  balances: Record<string, number>
  cash: number
  /** Fatura numarası -> durum, genel toplam ve kalan (kuruş). */
  invoices: Record<string, Omit<InvoiceRow, 'invoiceNumber'>>
}

/** Uygulamanın kendi okuma kanallarından güncel rakamlar. */
async function figures(): Promise<Figures> {
  const list = async <T>(group: string): Promise<T[]> => {
    const result = await page.evaluate<{ ok: boolean; data: { items: T[] } }>(
      `window.api.${group}.list({})`
    )
    expect(result.ok, group).toBe(true)
    return result.data.items
  }
  const products = await list<{ stockQuantity: number }>('product')
  const parties = await list<{ name: string; borcBakiye: number; alacakBakiye: number }>(
    'accountParty'
  )
  const accounts = await list<{ balance: number }>('cashAccount')
  const invoices = await list<InvoiceRow>('invoice')
  return {
    stock: products[0]?.stockQuantity ?? Number.NaN,
    balances: Object.fromEntries(parties.map((p) => [p.name, p.borcBakiye - p.alacakBakiye])),
    cash: accounts[0]?.balance ?? Number.NaN,
    invoices: Object.fromEntries(
      invoices.map((i) => [
        i.invoiceNumber ?? 'taslak',
        { status: i.status, grandTotal: i.grandTotal, remainingAmount: i.remainingAmount }
      ])
    )
  }
}

const invoiceNumbers = async (prefix: string): Promise<string[]> =>
  Object.keys((await figures()).invoices)
    .filter((n) => n.startsWith(prefix))
    .sort()

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-ticaret-'))
  await launch()
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  killLeftovers()
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
})

test('alış, satış, tahsilat, ödeme, iade, iptal ve yedekten dönüş rakamları tutar', async () => {
  let purchase = ''
  let sale = ''
  let cancelled = ''
  let atBackup: Figures
  let discarded = ''

  await test.step('kurulum, kasa, müşteri, tedarikçi ve ürün', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Ticaret Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()

    await goTo('Kasa/banka')
    await page.getByRole('button', { name: /Yeni kasa\/banka/ }).click()
    await fillField('Hesap adı', CASH)
    await fillField('Açılış bakiyesi', '10.000,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText(CASH)).toBeVisible()

    await addParty(CUSTOMER)
    await addParty(SUPPLIER, 'Tedarikçi')

    await goTo('Ürün/stok')
    await page.getByRole('button', { name: /Yeni ürün/ }).click()
    await fillField('Ürün adı', PRODUCT)
    await fillField('Alış fiyatı', '400,00')
    await fillField('Satış fiyatı', '650,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText(PRODUCT)).toBeVisible()
  })

  await test.step('alış ve satış faturası', async () => {
    await newInvoice('Alış', SUPPLIER, 20, '400,00')
    ;[purchase = ''] = await invoiceNumbers('ALS-')
    await newInvoice('Satış', CUSTOMER, 5, '650,00')
    ;[sale = ''] = await invoiceNumbers('SAT-')
    expect(await figures()).toEqual({
      stock: 15,
      balances: { [CUSTOMER]: 390_000, [SUPPLIER]: -960_000 },
      cash: 1_000_000,
      invoices: {
        [purchase]: { status: 'ISSUED', grandTotal: 960_000, remainingAmount: 960_000 },
        [sale]: { status: 'ISSUED', grandTotal: 390_000, remainingAmount: 390_000 }
      }
    })
  })

  await test.step('satış faturasından kısmi tahsilat; kalandan fazlası reddedilir', async () => {
    const detail = await openInvoice(sale)
    await payFromDetail(detail, 'Tahsilat al', '1.000,00')
    await expect(page.getByText('Tahsilat kaydedildi')).toBeVisible()
    await expect(detail).toContainText('2.900,00 ₺')
    const form = await payFromDetail(detail, 'Tahsilat al', '3.000,00')
    await expect(form).toContainText(/kalan/i)
    await expect(form).toContainText('2.900,00')
    await closeDialogs()
    const now = await figures()
    expect(now.cash).toBe(1_100_000)
    expect(now.balances[CUSTOMER]).toBe(290_000)
    expect(now.invoices[sale]?.remainingAmount).toBe(290_000)
  })

  await test.step('satış iadesi: stok geri gelir, cari ve fatura kalanı düşer', async () => {
    await returnFromDetail(await openInvoice(sale), 2)
    await closeDialogs()
    const now = await figures()
    const [creditNote = ''] = await invoiceNumbers('SIA-')
    // 2 x 650 + %20 = 1.560; kalan 2.900 - 1.560 = 1.340. Kasa değişmez.
    expect(now).toMatchObject({ stock: 17, cash: 1_100_000 })
    expect(now.balances[CUSTOMER]).toBe(134_000)
    expect(now.invoices[creditNote]?.grandTotal).toBe(156_000)
    expect(now.invoices[sale]?.remainingAmount).toBe(134_000)
  })

  await test.step('alış iadesi ve tedarikçiye kalan ödeme', async () => {
    await returnFromDetail(await openInvoice(purchase), 5)
    await closeDialogs()
    // 5 x 400 + %20 = 2.400; borcumuz 9.600 - 2.400 = 7.200.
    expect((await figures()).balances[SUPPLIER]).toBe(-720_000)
    const detail = await openInvoice(purchase)
    await payFromDetail(detail, 'Ödeme yap', '7.200,00')
    await expect(page.getByText('Ödeme kaydedildi')).toBeVisible()
    // Kalan kalmayınca ödeme düğmesi kalkar.
    await expect(detail.getByRole('button', { name: 'Ödeme yap' })).toHaveCount(0)
    await closeDialogs()
    const now = await figures()
    expect(now).toMatchObject({ stock: 12, cash: 380_000 })
    expect(now.balances[SUPPLIER]).toBe(0)
    expect(now.invoices[purchase]?.remainingAmount).toBe(0)
  })

  await test.step('fatura iptali etkisini geri alır, numara yeniden kullanılmaz', async () => {
    const before = await figures()
    await newInvoice('Satış', CUSTOMER, 3, '650,00')
    cancelled = (await invoiceNumbers('SAT-')).at(-1) ?? ''
    expect((await figures()).stock).toBe(9)
    await page
      .getByRole('row', { name: new RegExp(cancelled) })
      .getByRole('button', { name: /için işlemler$/ })
      .click()
    await page.getByRole('menuitem', { name: 'İptal et' }).click()
    await page.getByRole('button', { name: 'Faturayı iptal et' }).click()
    await expect(page.getByRole('row', { name: new RegExp(cancelled) })).toContainText('İptal')
    const now = await figures()
    expect(now.stock).toBe(before.stock)
    expect(now.balances).toEqual(before.balances)
    expect(now.cash).toBe(before.cash)
    expect(now.invoices[cancelled]?.status).toBe('CANCELLED')
  })

  await test.step('yedek al, sonra yeni satış ve cari detayından tahsilat', async () => {
    atBackup = await figures()
    await goTo('Yedekleme')
    await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
    await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()

    await newInvoice('Satış', CUSTOMER, 4, '650,00')
    discarded = (await invoiceNumbers('SAT-')).at(-1) ?? ''
    expect(discarded > cancelled).toBe(true)
    await goTo('Cariler')
    await page
      .getByRole('row', { name: new RegExp(CUSTOMER) })
      .getByText(CUSTOMER)
      .click()
    await page.getByRole('dialog').getByRole('button', { name: 'Tahsilat al' }).click()
    await selectField('Kasa/banka hesabı', CASH)
    await fillField('Tahsil edilen tutar', '500,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Tahsilat kaydedildi')).toBeVisible()
    await closeDialogs()
    const now = await figures()
    expect(now).toMatchObject({ stock: 8, cash: 430_000 })
    // 1.340 + 3.120 (4 x 650 + %20) - 500
    expect(now.balances[CUSTOMER]).toBe(396_000)
  })

  await test.step('geri yükleme: bütün rakamlar yedek anına döner', async () => {
    if (!app) throw new Error('uygulama açık değil')
    await goTo('Yedekleme')
    await page
      .getByRole('button', { name: /için işlemler$/ })
      .first()
      .click()
    await page.getByRole('menuitem', { name: 'Geri yükle' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Elle')).toBeVisible()
    const exited = new Promise((resolve) => app?.process().once('exit', resolve))
    await dialog.getByRole('button', { name: 'Geri yükle' }).click()
    await exited
    app = null
    killLeftovers()
    await launch()
    await login()
    expect(await figures()).toEqual(atBackup)
  })

  await test.step('geri yüklemeden sonra işlem sürer; numara dizisinde boşluk olmaz', async () => {
    await newInvoice('Satış', CUSTOMER, 1, '650,00')
    expect((await invoiceNumbers('SAT-')).at(-1)).toBe(discarded)
    const detail = await openInvoice(discarded)
    await payFromDetail(detail, 'Tahsilat al', '780,00')
    await expect(page.getByText('Tahsilat kaydedildi')).toBeVisible()
    await closeDialogs()
    const now = await figures()
    expect(now).toMatchObject({ stock: 11, cash: 458_000 })
    expect(now.balances[CUSTOMER]).toBe(atBackup.balances[CUSTOMER])
    expect(now.invoices[discarded]?.remainingAmount).toBe(0)
  })
})
