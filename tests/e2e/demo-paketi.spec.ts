import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

/**
 * S9-A6.2 demo paketi üreticisi (`npm run demo:paketi`). Geçici bir veri klasöründe örnek veriyi
 * kurar, final hikâyesinin istediği durumları (kritik stok, geciken vade, yaklaşan çek, geçmiş
 * aylar) ekler, uygulamanın kendi yedeğini alır ve `release/demo-paketi/` altına kurulum dosyası,
 * kılavuzlar ve demo betiğiyle birlikte koyar. Sonra yedeği boş bir kuruluma geri yükleyip
 * `docs/FINAL_DEMO.md` içindeki canlı adımların rakamlarını denetler. Tarihler üretim gününe
 * göredir. Gerçek veriye dokunmaz.
 */

const USERNAME = 'demo'
const PASSWORD = 'Demo-Parola-2026'
const OUT = resolve('release/demo-paketi')
const BACKUP_NAME = 'ornek-veri.db.gz'

test.skip(process.env['MHT_DEMO_PAKETI'] !== '1', 'yalnızca npm run demo:paketi ile')

let app: ElectronApplication | null = null
let page: Page
const dirs: string[] = []
let userDataDir: string

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mht-e2e-demo-paketi-'))
  dirs.push(dir)
  return dir
}

async function launch(extra: Record<string, string> = {}): Promise<void> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: { ...env, ...extra }
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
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

/** Sayfadaki `window.api` üzerinden çalışır; başarısız yanıt hata sayılır. */
const API_HELPERS = `
  const ok = async (p) => {
    const r = await p
    if (!r.ok) throw new Error(r.code + ': ' + r.message + ' ' + JSON.stringify(r.fieldErrors ?? {}))
    return r.data
  }
  const day = (offset) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    const two = (n) => String(n).padStart(2, '0')
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate())
  }
  const all = async (list) => (await ok(list({ page: 1, pageSize: 100 }))).items
  const byName = (items, name) => {
    const found = items.find((i) => i.name.startsWith(name))
    if (!found) throw new Error('Bulunamadı: ' + name)
    return found
  }
`

const run = <T>(body: string): Promise<T> =>
  page.evaluate<T>(`(async () => { ${API_HELPERS}\n${body} })()`)

/** Örnek verinin üzerine final hikâyesinde gösterilecek durumları ekler. */
const ENRICH = `
  await ok(window.api.company.update({
    title: 'Örnek Ticaret', taxNo: '1112223334', taxOffice: 'Kadıköy',
    address: 'Örnek Mahallesi, Deneme Sokak 1, İstanbul', phone: '0216 000 00 00',
    email: 'bilgi@ornek.example', logo: ''
  }))
  const parties = await all(window.api.accountParty.list)
  const yilmaz = byName(parties, 'Yılmaz')
  const kaya = byName(parties, 'Kaya')
  const supplier = byName(parties, 'Anadolu')
  const products = await all(window.api.product.list)
  const laptop = byName(products, 'Dizüstü')
  const keyboard = byName(products, 'Mekanik')
  const mouse = byName(products, 'Kablosuz')
  const accounts = await all(window.api.cashAccount.list)
  const till = byName(accounts, 'Merkez')
  const bank = byName(accounts, 'İş Bankası')

  const toner = await ok(window.api.product.create({
    code: 'PRD-004', name: 'Yazıcı toneri', purchasePrice: 60000, salePrice: 95000,
    vatRate: 20, criticalStockLevel: 8
  }))
  const line = (p, quantity, price) => ({ productId: p.id, quantity, unitPrice: price, vatRate: 20 })
  const invoice = (type, party, offset, items, dueOffset) =>
    ok(window.api.invoice.create({
      type, accountPartyId: party.id, issueDate: day(offset),
      dueDate: dueOffset === undefined ? null : day(dueOffset), items
    }))
  const pay = (inv, account, offset) =>
    ok(window.api.invoicePayment.create({
      invoiceId: inv.id, cashAccountId: account.id, amount: inv.grandTotal, date: day(offset)
    }))

  // Geçmiş aylar: dönem raporu ve grafikler dolu görünsün.
  const oldPurchase = await invoice('PURCHASE', supplier, -75, [
    line(laptop, 2, 2200000), line(keyboard, 10, 120000), line(mouse, 10, 35000),
    line(toner, 10, 60000)
  ], -30)
  await pay(oldPurchase, bank, -70)
  await pay(await invoice('SALES', kaya, -65, [line(laptop, 1, 3200000), line(mouse, 8, 65000)], -50), bank, -52)
  await pay(await invoice('SALES', yilmaz, -40, [line(keyboard, 6, 210000), line(mouse, 10, 65000)], -10), till, -35)

  // Kritik stok: 10 adet alınan tonerden 7'si satılır (eşik 8).
  await pay(await invoice('SALES', yilmaz, -20, [line(toner, 7, 95000)], -5), till, -18)

  // Geciken vade: 11 gün gecikmiş, hiç ödenmemiş satış.
  await invoice('SALES', kaya, -25, [line(laptop, 1, 3200000)], -11)

  for (const offset of [-62, -32, -2]) {
    await ok(window.api.incomeExpense.create({
      type: 'EXPENSE', category: 'Kira', amount: 800000, date: day(offset),
      cashAccountId: bank.id, description: 'Dükkân kirası'
    }))
  }
  await ok(window.api.incomeExpense.create({
    type: 'EXPENSE', category: 'Elektrik, su, doğalgaz', amount: 145000, date: day(-8),
    cashAccountId: till.id, description: 'Elektrik faturası'
  }))

  // Bu ayın cirosu boş görünmesin: bugün kesilip hemen tahsil edilen küçük satış.
  await pay(await invoice('SALES', kaya, 0, [line(mouse, 4, 65000)]), till, 0)

  // Yaklaşan vade: alınan çek.
  await ok(window.api.cheque.create({
    direction: 'RECEIVED', kind: 'CHEQUE', documentNumber: 'CK-1001', bankName: 'Örnek Bank',
    issueDate: day(-3), dueDate: day(4), amount: 1500000, accountPartyId: yilmaz.id
  }))
`

/** FINAL_DEMO.md aşama 3–4: canlı kesilen satış ve kısmi tahsilat. */
const LIVE_STEPS = `
  const parties = await all(window.api.accountParty.list)
  const yilmaz = byName(parties, 'Yılmaz')
  const keyboard = byName(await all(window.api.product.list), 'Mekanik')
  const bank = byName(await all(window.api.cashAccount.list), 'İş Bankası')
  const read = async () => ({
    stok: (await ok(window.api.product.getById({ id: keyboard.id }))).stockQuantity,
    cari: (await ok(window.api.accountParty.getDetail({ accountPartyId: yilmaz.id }))).summary
      .netBalance,
    banka: (await ok(window.api.cashAccount.getById({ id: bank.id }))).balance
  })
  const once = await read()
  const sale = await ok(window.api.invoice.create({
    type: 'SALES', accountPartyId: yilmaz.id, issueDate: day(0), dueDate: day(30),
    items: [{ productId: keyboard.id, quantity: 2, unitPrice: 210000, vatRate: 20 }]
  }))
  await ok(window.api.invoicePayment.create({
    invoiceId: sale.id, cashAccountId: bank.id, amount: 200000
  }))
  return { once, sonra: await read(), toplam: sale.grandTotal }
`

interface LiveResult {
  once: { stok: number; cari: number; banka: number }
  sonra: { stok: number; cari: number; banka: number }
  toplam: number
}

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  for (const dir of dirs) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})

test('demo paketi üretilir ve boş kuruluma geri yüklenip denenir', async () => {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const backupPath = join(OUT, BACKUP_NAME)

  await test.step('örnek veri kurulumu', async () => {
    userDataDir = tempDir()
    await launch({ MHT_ENABLE_DEMO_SEED: '1' })
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Örnek Ticaret')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()
    await run('await ok(window.api.demo.seedData())')
    await run(ENRICH)
  })

  await test.step('uyarılar: kritik stok, geciken fatura, yaklaşan çek', async () => {
    const open = await run<{ ruleCode: string; title: string }[]>(
      `return (await ok(window.api.notification.list({ filter: 'open', page: 1, pageSize: 100 })))
        .items.map((n) => ({ ruleCode: n.ruleCode, title: n.title }))`
    )
    for (const n of open) console.log(n.title)
    const rules = open.map((n) => n.ruleCode)
    expect(rules).toEqual(expect.arrayContaining(['CRITICAL_STOCK', 'INVOICE_DUE', 'CHEQUE_DUE']))
  })

  await test.step('yedek pakete kopyalanır', async () => {
    const dir = join(userDataDir, 'Yedekler')
    const names = (): string[] =>
      existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.db.gz')) : []
    const before = new Set(names())
    await page.getByRole('menuitem', { name: 'Yedekleme' }).click()
    await page.getByRole('button', { name: 'Şimdi yedekle' }).click()
    await expect(page.locator('.ant-message').getByText(/Yedek alındı/)).toBeVisible()
    const created = names().filter((f) => !before.has(f))
    expect(created).toHaveLength(1)
    copyFileSync(join(dir, created[0] ?? ''), backupPath)
    await app?.close()
    app = null
  })

  await test.step('boş kuruluma geri yükleme', async () => {
    userDataDir = tempDir()
    await launch()
    await page.getByRole('button', { name: 'Yedekten geri dön' }).click()
    await app?.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
    }, backupPath)
    await page.getByRole('button', { name: 'Dosyadan geri dön' }).click()
    const confirm = page.getByRole('dialog')
    await expect(confirm.getByText(basename(backupPath)).first()).toBeVisible()
    // Yeniden başlayan süreci Playwright izleyemez; kapanış beklenip uygulama yeniden açılır.
    await app?.evaluate(({ app: electronApp }) => {
      electronApp.relaunch = () => undefined
    })
    const exited = new Promise((done) => app?.process().once('exit', done))
    await confirm.getByRole('button', { name: 'Geri yükle' }).click()
    await exited
    app = null
    await launch()
    await login()
    await page.screenshot({ path: test.info().outputPath('ozet.png') })
  })

  await test.step('canlı adımların rakamları', async () => {
    const result = await run<LiveResult>(LIVE_STEPS)
    expect(result.toplam).toBe(504_000)
    expect(result.once.stok).toBe(19)
    expect(result.sonra.stok).toBe(17)
    expect(result.sonra.cari - result.once.cari).toBe(304_000)
    expect(result.sonra.banka - result.once.banka).toBe(200_000)
    test.info().annotations.push({ type: 'canlı adımlar', description: JSON.stringify(result) })
    console.log(JSON.stringify(result))
  })

  await test.step('paketin diğer dosyaları', () => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
    const installer = `MHT-On-Muhasebe-Kurulum-${version}.exe`
    const source = resolve('release', installer)
    expect(existsSync(source), 'önce "npm run dist" ile kurulum dosyasını üretin').toBe(true)
    copyFileSync(source, join(OUT, installer))
    for (const name of [
      'FINAL_DEMO.md',
      'MHT_Kullanim_Kilavuzu.pdf',
      'MHT_Kurtarma_Kilavuzu.pdf'
    ]) {
      copyFileSync(resolve('docs', name), join(OUT, name))
    }
    const sums = [installer, BACKUP_NAME].map((name) => {
      const hash = createHash('sha256')
        .update(readFileSync(join(OUT, name)))
        .digest('hex')
      return `${hash.toUpperCase()}  ${name}`
    })
    const today = new Date().toLocaleDateString('tr-TR')
    writeFileSync(
      join(OUT, 'OZET.txt'),
      [`MHT Ön Muhasebe ${version} demo paketi, üretim günü: ${today}`, '', ...sums, ''].join(
        '\r\n'
      )
    )
  })
})
