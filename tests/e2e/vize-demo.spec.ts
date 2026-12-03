import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import ExcelJS from 'exceljs'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Vize demo senaryosu: kurulum -> giriş -> müşteri -> ürün -> alış faturası (stok girişi) ->
 * satış faturası (stok çıkışı) -> tahsilat -> ekstre ve rapor. Her adım gerçek arayüzden yapılır.
 */

const USERNAME = 'demo'
const PASSWORD = 'Demo-Parola-2026'

let app: ElectronApplication
let page: Page
let userDataDir: string

function cleanEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    // Bu değişken tanımlıysa Electron uygulamayı düz Node gibi başlatır.
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  return env
}

/** Etiket metnine göre form satırı; Ant Design etiketleri girdiye bağlamadığı için etiketten bulunur. */
function formItem(label: string): Locator {
  return page.locator('.ant-form-item').filter({ has: page.locator(`label[title="${label}"]`) })
}

async function fillField(label: string, value: string): Promise<void> {
  await formItem(label).locator('input, textarea').first().fill(value)
}

/** Açık Ant Design listesinden metne göre seçenek seçer. */
async function chooseOption(text: string): Promise<void> {
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .getByText(text, { exact: false })
    .first()
    .click()
}

async function selectField(label: string, option: string): Promise<void> {
  await formItem(label).locator('.ant-select').click()
  await chooseOption(option)
}

/** `aria-label` taşıyan seçim kutusu (fatura satırı ve cari seçimi). */
async function selectByAria(trigger: Locator, option: string): Promise<void> {
  await trigger.click()
  await chooseOption(option)
}

/** Açık pencereleri Esc ile tek tek kapatır (üst üste açılanlar ve kapanış animasyonu dahil). */
async function closeAllDialogs(): Promise<void> {
  // Kapanmakta olan pencerenin düğmesi tıklanırken kaybolabilir: pencere kalmayana dek denenir.
  await expect(async () => {
    if ((await page.getByRole('dialog').count()) > 0) {
      await page.locator('.ant-modal-close:visible').last().click({ timeout: 1_000 })
    }
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}

async function goTo(label: string): Promise<void> {
  await page.getByRole('menuitem', { name: label }).click()
}

/** Liste satırının sağdaki "⋯" menüsünden işlem seçer (S8-A3). */
async function rowAction(row: RegExp, action: string): Promise<void> {
  await page
    .getByRole('row', { name: row })
    .getByRole('button', { name: /için işlemler$/ })
    .click()
  await page.getByRole('menuitem', { name: action }).click()
}

/** "Yazdır" menüsünden önizleme açar; açılan betiksiz önizleme penceresini döndürür. */
async function openPrintPreview(): Promise<Page> {
  const opened = app.waitForEvent('window')
  await page.getByRole('button', { name: /Yazdır$/ }).click()
  await page.getByRole('menuitem', { name: 'Önizle ve yazdır' }).click()
  const preview = await opened
  await preview.waitForLoadState('domcontentloaded')
  return preview
}

/** Önizlemeyi Esc ile kapatır (gerçek giriş yolundan; CDP tuşları pencereye ulaşmaz). */
async function closePrintPreview(preview: Page): Promise<void> {
  const closed = preview.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.getTitle().endsWith('önizleme'))
    win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
  })
  await closed
}

/** "Yazdır" menüsünden PDF kaydeder (kayıt penceresi taklit edilir); A4 PDF olduğu denetlenir. */
async function savePrintPdf(fileName: string): Promise<void> {
  const file = join(userDataDir, fileName)
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
  }, file)
  await page.getByRole('button', { name: /Yazdır$/ }).click()
  await page.getByRole('menuitem', { name: 'PDF olarak kaydet' }).click()
  await expect(page.getByText(`PDF kaydedildi: ${fileName}`)).toBeVisible()
  const pdf = readFileSync(file)
  expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(pdf.toString('latin1')).toMatch(/\/MediaBox\s*\[\s*0 0 59[45](\.\d+)? 84[12](\.\d+)?\s*\]/)
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-'))
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  page = await app.firstWindow()
  if (process.env['E2E_DEBUG']) {
    app.process().stdout?.on('data', (d: Buffer) => process.stdout.write(`[main] ${d.toString()}`))
    app.process().stderr?.on('data', (d: Buffer) => process.stdout.write(`[main!] ${d.toString()}`))
    page.on('console', (m) =>
      process.stdout.write(`[page] ${m.text()}
`)
    )
    page.on('pageerror', (e) =>
      process.stdout.write(`[pageerror] ${e.message}
`)
    )
  }
  await page.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app.close()
  rmSync(userDataDir, { recursive: true, force: true })
})

test('vize demo senaryosu', async () => {
  await test.step('ilk kurulum: firma bilgisi, kullanıcı ve kurtarma kodu', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Demo Ticaret Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()

    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()

    await expect(page.getByTestId('recovery-code')).toBeVisible()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
  })

  await test.step('giriş', async () => {
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
  })

  await test.step('kasa hesabı ekleme', async () => {
    await goTo('Kasa/banka')
    await page.getByRole('button', { name: /Yeni kasa\/banka/ }).click()
    await fillField('Hesap adı', 'Merkez TL Kasası')
    await fillField('Açılış bakiyesi', '5.000,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Merkez TL Kasası')).toBeVisible()
    await expect(page.getByText('5.000,00 ₺').first()).toBeVisible()
  })

  await test.step('müşteri ve tedarikçi ekleme', async () => {
    await goTo('Cariler')
    await page.getByRole('button', { name: 'Yeni cari' }).click()
    await fillField('Ad', 'Ahmet Yılmaz - Teknoloji A.Ş.')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Ahmet Yılmaz - Teknoloji A.Ş.')).toBeVisible()

    await page.getByRole('button', { name: 'Yeni cari' }).click()
    await fillField('Ad', 'Toptan Elektronik Sanayi A.Ş.')
    await selectField('Cari türü', 'Tedarikçi')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Toptan Elektronik Sanayi A.Ş.')).toBeVisible()
  })

  await test.step('ürün ekleme', async () => {
    await goTo('Ürün/stok')
    await page.getByRole('button', { name: /Yeni ürün/ }).click()
    await fillField('Ürün adı', 'Kablosuz Fare')
    await fillField('Alış fiyatı', '400,00')
    await fillField('Satış fiyatı', '650,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Kablosuz Fare')).toBeVisible()
  })

  await test.step('alış faturası: stok girişi', async () => {
    await goTo('Faturalar')
    await page
      .locator('main')
      .getByRole('button', { name: /Yeni fatura/ })
      .click()
    await selectField('Fatura türü', 'Alış')
    await selectByAria(page.getByLabel('Cari', { exact: true }), 'Toptan Elektronik')
    await selectByAria(page.getByLabel('Ürün', { exact: true }).first(), 'Kablosuz Fare')
    await page.getByLabel('Miktar').first().fill('20')
    await page.getByLabel('Birim fiyat').first().fill('400,00')
    await page.getByRole('button', { name: /Kaydet ve onayla/ }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('row', { name: /Toptan Elektronik/ })).toContainText('Alış')
  })

  await test.step('satış faturası: stok çıkışı', async () => {
    await page
      .locator('main')
      .getByRole('button', { name: /Yeni fatura/ })
      .click()
    await selectByAria(page.getByLabel('Cari', { exact: true }), 'Ahmet Yılmaz')
    await selectByAria(page.getByLabel('Ürün', { exact: true }).first(), 'Kablosuz Fare')
    await page.getByLabel('Miktar').first().fill('5')
    await page.getByLabel('Birim fiyat').first().fill('650,00')
    await page.getByRole('button', { name: /Kaydet ve onayla/ }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('row', { name: /Ahmet Yılmaz/ })).toContainText('Satış')
  })

  await test.step('fatura çıktısı: A4 önizleme ve PDF (S7-A1.2)', async () => {
    // Listeden "Yazdır": önizleme ayrı, betiksiz pencerede açılır.
    const opened = app.waitForEvent('window')
    await rowAction(/Ahmet Yılmaz/, 'Yazdır')
    const preview = await opened
    await preview.waitForLoadState('domcontentloaded')
    await expect(preview.getByText('Satış faturası')).toBeVisible()
    await expect(preview.getByText('Ahmet Yılmaz - Teknoloji A.Ş.')).toBeVisible()
    await expect(preview.getByText('SAT-2026-0001')).toBeVisible()
    // 5 x 650,00 + %20 KDV: matrah 3.250,00, KDV 650,00, genel toplam 3.900,00.
    await expect(preview.getByRole('table', { name: 'KDV dökümü' })).toContainText('3.250,00 ₺')
    await expect(preview.getByRole('table', { name: 'Toplamlar' })).toContainText('3.900,00 ₺')
    await expect(preview.locator('.status-band')).toHaveCount(0)
    await preview.screenshot({ path: join('test-results', 'invoice-preview.png') })
    const closed = preview.waitForEvent('close')
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.getTitle().endsWith('önizleme'))
      win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    })
    await closed

    // Fatura ayrıntısından doğrudan PDF; kayıt penceresi taklit edilir.
    const file = join(userDataDir, 'satis-faturasi.pdf')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    }, file)
    await page
      .getByRole('row', { name: /Ahmet Yılmaz/ })
      .getByText('Ahmet Yılmaz - Teknoloji A.Ş.', { exact: true })
      .click()
    // S7-A1.4: Ctrl+Shift+P doğrudan PDF kaydeder (ayrıntı penceresi yazdırılabilir ekrandır).
    await expect(page.getByRole('dialog')).toContainText('SAT-2026-0001')
    await page.keyboard.press('Control+Shift+P')
    await expect(page.getByText('PDF kaydedildi: satis-faturasi.pdf')).toBeVisible()
    const pdf = readFileSync(file)
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.toString('latin1')).toMatch(
      /\/MediaBox\s*\[\s*0 0 59[45](\.\d+)? 84[12](\.\d+)?\s*\]/
    )
    // Ctrl+P: önizleme, listedeki satır düğmesi değil ayrıntı penceresindeki fatura için açılır.
    const openedByKey = app.waitForEvent('window')
    await page.keyboard.press('Control+P')
    const keyPreview = await openedByKey
    await keyPreview.waitForLoadState('domcontentloaded')
    await expect(keyPreview.getByText('SAT-2026-0001')).toBeVisible()
    await closePrintPreview(keyPreview)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  })

  await test.step('içe aktarma şablonları: cari ve ürün (S7-A2.1)', async () => {
    for (const [menu, file, firstHeader] of [
      ['Ürün/stok', 'urun-sablonu.xlsx', 'Stok kodu'],
      ['Cariler', 'cari-sablonu.xlsx', 'Cari kodu']
    ] as const) {
      await goTo(menu)
      const target = join(userDataDir, file)
      await app.evaluate(({ dialog }, p) => {
        dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: p })
      }, target)
      await page.getByRole('button', { name: 'Şablon indir' }).click()
      await expect(page.getByText(`Şablon kaydedildi: ${file}`)).toBeVisible()
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.readFile(target)
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Şablon', 'Örnek', 'Açıklama'])
      expect(wb.getWorksheet('Şablon')?.getRow(1).getCell(1).value).toBe(firstHeader)
    }
    await page.screenshot({ path: join('test-results', 'import-template-button.png') })
  })

  await test.step('içe aktarma: dosya okuma, sütun eşleştirme, önizleme (S7-A2.2)', async () => {
    await goTo('Ürün/stok')
    const file = join(userDataDir, 'urunler-ice.xlsx')
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Liste')
    ws.addRow(['ÜRÜN ADI', 'satış fiyatı', 'Barkod'])
    ws.addRow(['Mouse pad', 120, '5550001'])
    ws.addRow(['Kulaklık', 800, '5550002'])
    ws.addRow(['K', 'abc', '5550003'])
    await wb.xlsx.writeFile(file)
    await app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [p] })
    }, file)
    await page.getByRole('button', { name: 'İçe aktar' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('urunler-ice.xlsx · Liste sayfası · 3 satır')
    await expect(dialog.getByRole('row', { name: /Mouse pad/ })).toContainText('120')
    await expect(dialog.getByRole('row', { name: /Kulaklık/ })).toContainText('5550002')
    // Denetim (S7-A2.3): 4. satırda ad ve fiyat hatası; hata raporu indirilir.
    await dialog.getByRole('button', { name: 'Satırları denetle' }).click()
    await expect(dialog).toContainText('2 satır geçerli, 1 satırda hata var')
    await expect(dialog.getByRole('row', { name: /^4 Satış fiyatı/ })).toContainText('sayı olmalı')
    const report = join(userDataDir, 'hatali-satirlar.xlsx')
    await app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: p })
    }, report)
    await dialog.getByRole('button', { name: 'Hata raporunu indir' }).click()
    await expect(page.getByText('Hata raporu kaydedildi: hatali-satirlar.xlsx')).toBeVisible()
    const rb = new ExcelJS.Workbook()
    await rb.xlsx.readFile(report)
    expect(rb.getWorksheet('Hatalar')?.getRow(2).getCell(1).value).toBe(4)
    await page.screenshot({ path: join('test-results', 'import-validation.png') })
    // Kayıt (S7-A2.4): yalnızca 2 geçerli satır eklenir, liste yenilenir.
    await dialog.getByRole('button', { name: 'Geçerli 2 satırı kaydet' }).click()
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click()
    await expect(page.getByText('2 kayıt eklendi')).toBeVisible()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('row', { name: /Mouse pad/ })).toContainText('STK-0002')
    await expect(page.getByRole('row', { name: /Kulaklık/ })).toContainText('800,00')
    await expect(page.getByRole('row', { name: /^.*K\s.*5550003/ })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  })

  await test.step('stok kontrolü: 20 giriş - 5 çıkış = 15', async () => {
    await goTo('Ürün/stok')
    // Dar pencerede kod ve barkod gizlenir; stok sütunu tam '15' metnini taşıyan hücredir.
    await expect(
      page
        .getByRole('row', { name: /Kablosuz Fare/ })
        .getByRole('cell')
        .filter({ hasText: /^15$/ })
    ).toHaveCount(1)
  })

  await test.step('tahsilat alma', async () => {
    await goTo('Cariler')
    // İşlemler cari detayındaki düğmelerdedir (listede "⋯" menüsü yok).
    await page
      .getByRole('row', { name: /Ahmet Yılmaz/ })
      .getByText('Ahmet Yılmaz - Teknoloji A.Ş.', { exact: true })
      .click()
    await page.getByRole('dialog').getByRole('button', { name: 'Tahsilat al' }).click()
    await selectField('Kasa/banka hesabı', 'Merkez TL Kasası')
    await fillField('Tahsil edilen tutar', '1.000,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Tahsilat kaydedildi')).toBeVisible()
  })

  await test.step('cari detayı ve ekstre', async () => {
    // Tahsilattan sonra detay açık kalır ve yenilenir.
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Net bakiye')).toBeVisible()
    // Satış 5 x 650 + %20 KDV = 3.900,00; tahsilat 1.000,00; kalan 2.900,00 borç.
    await expect(dialog.getByText('2.900,00 ₺ borç').first()).toBeVisible()
    // Hareketler ayrı sekme olmadan doğrudan görünür; fatura numarası tıklanınca fatura detayı açılır.
    await expect(dialog.getByText('Son hareketler')).toBeVisible()
    await expect(dialog.getByText('Tahsilat').first()).toBeVisible()
    await dialog.getByRole('button', { name: /SAT-2026-0001 faturasını aç/ }).click()
    await expect(page.getByRole('dialog').last()).toContainText('SAT-2026-0001')
    await closeAllDialogs()
  })

  await test.step('cari ekstre çıktısı (S7-A1.3)', async () => {
    await page
      .getByRole('row', { name: /Ahmet Yılmaz/ })
      .getByText('Ahmet Yılmaz - Teknoloji A.Ş.', { exact: true })
      .click()
    await page.getByRole('dialog').getByRole('button', { name: 'Tüm hareketler' }).click()
    await expect(page.getByRole('dialog').last()).toContainText('Cari hareketleri: Ahmet Yılmaz')
    const preview = await openPrintPreview()
    await expect(preview.getByText('Cari hesap ekstresi')).toBeVisible()
    // Satış 3.900,00 borç, tahsilat 1.000,00 alacak; net 2.900,00 borç.
    const totals = preview.getByRole('table', { name: 'Ekstre toplamları' })
    await expect(totals).toContainText('3.900,00 ₺')
    await expect(totals).toContainText('2.900,00 ₺ borç')
    await preview.screenshot({ path: join('test-results', 'statement-preview.png') })
    await closePrintPreview(preview)
    await savePrintPdf('cari-ekstre.pdf')
    await closeAllDialogs()
  })

  await test.step('rapor: bu yıl gelir, gider, nakit', async () => {
    await goTo('Raporlar')
    // Rapor sayfa açılınca bu ay için gelir; dönem değişince düğmeye basmadan yenilenir.
    await expect(page.getByText('Gelir (KDV hariç)')).toBeVisible()
    await page.getByText('Bu yıl', { exact: true }).click()
    await expect(page.getByText('Gelir (KDV hariç)')).toBeVisible()
    // Satış 5 x 650 = 3.250,00 KDV hariç, 3.900,00 KDV dahil.
    await expect(page.getByText('3.250,00 ₺').first()).toBeVisible()
    await expect(page.getByText('3.900,00 ₺').first()).toBeVisible()
    // Nakit: kasa açılışı 5.000,00 + tahsilat 1.000,00 = dönem sonu 6.000,00.
    await expect(page.getByText('Dönem sonu').first()).toBeVisible()
    await expect(page.getByText('6.000,00 ₺').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Dışa aktar/ })).toBeEnabled()
  })

  await test.step('rapor: Excel/CSV dışa aktarma', async () => {
    // Windows kayıt penceresi otomatik testte açılamaz; main süreçte seçilen yol taklit edilir.
    const file = join(userDataDir, 'donem-raporu.csv')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    }, file)
    await page.getByRole('button', { name: /Dışa aktar/ }).click()
    await page.getByText('CSV (.csv)').click()
    await expect(page.getByText(/satır kaydedildi: donem-raporu\.csv/)).toBeVisible()
    expect(existsSync(file)).toBe(true)
    const csv = readFileSync(file).subarray(3).toString('utf8')
    // Ekrandaki rakamlar dosyada: satış KDV hariç 3.250,00, dahil 3.900,00, kasa dönem sonu 6.000,00.
    expect(csv).toContain('Gelir;Satış (KDV hariç);3250,00;1')
    expect(csv).toContain('Gelir;Satış (KDV dahil);3900,00;')
    expect(csv).toContain('Nakit (toplam);Dönem sonu;6000,00;')

    // Çıktı ekrandaki dönemle aynı rakamları basar (S7-A1.3).
    const preview = await openPrintPreview()
    await expect(preview.getByText('Dönem raporu', { exact: true })).toBeVisible()
    await expect(preview.getByRole('table', { name: 'Gelir ve gider' })).toContainText('3.250,00 ₺')
    await expect(preview.getByRole('table', { name: 'Kasa ve banka' })).toContainText('6.000,00 ₺')
    await closePrintPreview(preview)
  })

  await test.step('rapor: alacak/borç yaşlandırma ve cari detayına geçiş', async () => {
    await page.getByRole('tab', { name: 'Yaşlandırma' }).click()
    // Satış 3.900,00 - tahsilat 1.000,00 = 2.900,00 açık alacak; vadesi bugün, gecikme yok.
    const row = page.getByRole('row', { name: /Ahmet Yılmaz/ })
    await expect(row).toContainText('2.900,00 ₺')
    await expect(row).toContainText('Vadesinde')
    await expect(page.getByText(/Toplam alacak 2\.900,00 ₺ · vadesi geçmiş yok/)).toBeVisible()
    await row.click()
    await expect(page.getByRole('dialog')).toContainText('Cari detayı: Ahmet Yılmaz')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    // Alış 20 x 400,00 + %20 KDV = 9.600,00 açık borç.
    await page.getByText('Borçlar', { exact: true }).click()
    await expect(page.getByRole('row', { name: /Toptan Elektronik/ })).toContainText('9.600,00 ₺')

    // Çıktı ekranda seçili tarafı (borç) basar (S7-A1.3).
    const preview = await openPrintPreview()
    const table = preview.getByRole('table', { name: 'Borç yaşlandırma' })
    await expect(table).toContainText('Toptan Elektronik')
    await expect(table).toContainText('9.600,00 ₺')
    await expect(preview.getByText(/Ahmet Yılmaz/)).toHaveCount(0)
    await closePrintPreview(preview)
  })

  await test.step('rapor: cari özeti (dönem seçimi sekmeler arasında ortak)', async () => {
    await page.getByRole('tab', { name: 'Cari özeti' }).click()
    // Dönem raporu sekmesinde seçilen "Bu yıl" burada da seçili.
    await expect(page.getByRole('radio', { name: 'Bu yıl' })).toBeChecked()
    // Ahmet: satış 3.900,00 borç, tahsilat 1.000,00 alacak, dönem sonu 2.900,00.
    const row = page.getByRole('row', { name: /Ahmet Yılmaz/ })
    await expect(row).toContainText('3.900,00 ₺')
    await expect(row).toContainText('1.000,00 ₺')
    await expect(row).toContainText('2.900,00 ₺')
    // Tedarikçi: alış 9.600,00 alacak, dönem sonu eksi (biz borçluyuz).
    await expect(page.getByRole('row', { name: /Toptan Elektronik/ })).toContainText('-9.600,00 ₺')
    await row.click()
    await expect(page.getByRole('dialog')).toContainText('Cari detayı: Ahmet Yılmaz')
    await page.keyboard.press('Escape')
  })

  await test.step('rapor: ürün özeti ve stok hareketlerine geçiş', async () => {
    await page.getByRole('tab', { name: 'Ürün özeti' }).click()
    await expect(page.getByRole('radio', { name: 'Bu yıl' })).toBeChecked()
    // Alış 20, satış 5: dönem sonu 15; satış 5 x 650 = 3.250,00, alış 20 x 400 = 8.000,00 (KDV hariç).
    const row = page.getByRole('row', { name: /Kablosuz Fare/ })
    await expect(row).toContainText('15')
    await expect(row).toContainText('3.250,00 ₺')
    await expect(row).toContainText('8.000,00 ₺')
    await row.click()
    await expect(page.getByRole('dialog')).toContainText('Stok hareketleri: Kablosuz Fare')
    await page.keyboard.press('Escape')
  })

  await test.step('rapor: nakit akışı, eksi bakiye uyarısı, faturaya geçiş ve dışa aktarma', async () => {
    await page.getByRole('tab', { name: 'Nakit akışı' }).click()
    // Kasa 6.000,00; bugün vadeli satış kalanı 2.900,00 ve alış 9.600,00: gün sonu -700,00.
    await expect(page.getByText('Bugünkü mevcut')).toBeVisible()
    await expect(page.getByText('6.000,00 ₺').first()).toBeVisible()
    await expect(page.getByText('Bakiye bugün gün sonunda eksiye düşüyor')).toBeVisible()
    const today = page.getByRole('row', { name: /\(bugün\)/ })
    await expect(today).toContainText('2.900,00 ₺')
    await expect(today).toContainText('9.600,00 ₺')
    await expect(today).toContainText('-700,00 ₺')
    await today.getByRole('button').first().click()
    // Açılan gün satırı içteki fatura tablosunu da kapsar: en içteki satır alınır.
    await expect(page.getByRole('row', { name: /Toptan Elektronik/ }).last()).toContainText('Ödeme')
    await page
      .getByRole('row', { name: /Ahmet Yılmaz/ })
      .last()
      .getByRole('button', { name: 'Faturayı aç' })
      .click()
    await expect(page.getByRole('dialog')).toContainText('Ahmet Yılmaz')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()

    const file = join(userDataDir, 'nakit-akisi.csv')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    }, file)
    await page.getByRole('button', { name: /Dışa aktar/ }).click()
    await page.getByText('CSV (.csv)').click()
    await expect(page.getByText(/satır kaydedildi: nakit-akisi\.csv/)).toBeVisible()
    const csv = readFileSync(file).subarray(3).toString('utf8')
    expect(csv).toContain(';Gün;;;6000,00;2900,00;9600,00;-700,00')
    expect(csv).toContain(';Tahsilat (vade yok);')
  })

  await test.step('kasa: gün sonu raporu, tür kırılımı ve dışa aktarma', async () => {
    await goTo('Kasa/banka')
    await page.getByRole('tab', { name: 'Gün sonu raporu' }).click()
    // Bugün: kasa açılışı 5.000,00 ve tahsilat 1.000,00; gün başı 0, gün sonu 6.000,00 (= hesap bakiyesi).
    const row = page.getByRole('row', { name: /Merkez TL Kasası/ }).first()
    await expect(row).toContainText('6.000,00 ₺')
    await expect(page.getByRole('row', { name: /^Açılış bakiyesi/ })).toContainText('5.000,00 ₺')
    const collection = page.getByRole('row', { name: /Tahsilat.*Ahmet Yılmaz/ })
    await expect(collection).toContainText('1.000,00 ₺')
    await expect(collection).toContainText('6.000,00 ₺')

    const file = join(userDataDir, 'gun-sonu.csv')
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: target })
    }, file)
    await page.getByRole('button', { name: /Dışa aktar/ }).click()
    await page.getByText('CSV (.csv)').click()
    await expect(page.getByText(/satır kaydedildi: gun-sonu\.csv/)).toBeVisible()
    const csv = readFileSync(file).subarray(3).toString('utf8')
    expect(csv).toContain(';Merkez TL Kasası;;;;0,00;6000,00;0,00;6000,00')

    // Gün sonu raporu A4 PDF olarak (S7-A1.3).
    await savePrintPdf('gun-sonu.pdf')
    expect(csv).toContain(';Tahsilat;Ahmet Yılmaz - Teknoloji A.Ş.;;;1000,00;;6000,00')
  })

  await test.step('bildirim merkezi: gerekçeli uyarı, kayda gitme, okundu', async () => {
    // Vadesiz satış faturası (kalan 2.900,00) ve alış faturası bugün vadeli: iki "yaklaşan" bildirim.
    const bell = page.getByRole('button', { name: /^Bildirimler: \d+ okunmamış/ })
    await expect(bell).toBeVisible()
    await bell.click()
    const drawer = page.getByRole('dialog', { name: 'Bildirimler' })
    const sale = drawer.locator('li', { hasText: 'Yaklaşan tahsilat' })
    await expect(sale).toContainText('vadesi bugün')
    await expect(sale).toContainText('Kalan alacak 2.900,00 ₺')
    await expect(sale).toContainText('Vade tarihi yazılmamış')
    await sale.getByRole('button', { name: 'Faturayı aç' }).click()
    await expect(page.getByRole('dialog').last()).toContainText('SAT-')
    await page.keyboard.press('Escape')
    // Açılan bildirim okundu sayıldı; kalanı topluca okundu say.
    await drawer.getByRole('button', { name: 'Tümünü okundu say' }).click()
    await expect(drawer.getByText('Okunmamış bildirim yok')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Bildirimler: okunmamış yok' })).toBeVisible()
  })

  await test.step('denetim kaydı: süzgeç, ayrıntı, önceki/sonraki, ilgili kayıt', async () => {
    await goTo('Denetim kaydı')
    await expect(page.getByText('Tahsilat alındı').first()).toBeVisible()
    const entity = page.getByLabel('Varlık türü')
    // Varlık türü seçenekleri liste yanıtıyla gelir; yanıt yazarken gelirse arama sıfırlanır.
    // Seçim gerçekten uygulanana kadar yeniden denenir.
    await expect(async () => {
      await entity.click()
      await entity.fill('Fatura')
      await expect(page.locator('.ant-select-item-option-active')).toHaveText('Fatura')
      await entity.press('Enter')
      await expect(page.locator('.ant-select').filter({ has: entity })).toContainText('Fatura', {
        timeout: 1_000
      })
    }).toPass({ timeout: 15_000 })
    const rows = page.locator('.ant-table-tbody tr.ant-table-row')
    await expect(rows).toHaveCount(2) // alış ve satış faturası
    await expect(rows.first()).toContainText('Fatura oluşturuldu')
    await rows.first().click()
    const dialog = page.getByRole('dialog', { name: 'Fatura oluşturuldu' })
    await expect(dialog).toContainText('Varlık')
    await expect(dialog).toContainText('Fatura')
    await page.keyboard.press('Alt+ArrowDown')
    await expect(dialog.getByRole('button', { name: /Sonraki/ })).toBeDisabled()
    await dialog.getByRole('button', { name: 'İlgili kaydı aç' }).click()
    await expect(page.getByRole('dialog').last()).toContainText('ALS-')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })

  await test.step('iade faturası: kısmi iade, hak aşımı ve liste (S7-A3.1)', async () => {
    await goTo('Faturalar')
    await page
      .getByRole('row', { name: /Ahmet Yılmaz/ })
      .getByText('Ahmet Yılmaz - Teknoloji A.Ş.', { exact: true })
      .click()
    await page.getByRole('dialog').getByRole('button', { name: 'İade faturası kes' }).click()
    const dialog = page.getByRole('dialog').last()
    await expect(dialog).toContainText('İade faturası: SAT-2026-0001')
    // Faturada 5 adet var: 6 adet iade edilemez.
    const qty = dialog.getByLabel('Kablosuz Fare iade miktarı')
    await qty.fill('6')
    await qty.blur()
    await expect(dialog).toContainText('En fazla 5')
    await qty.fill('2')
    await qty.blur()
    await dialog.getByRole('button', { name: 'İade faturasını oluştur' }).click()
    await expect(page.getByText('İade faturası kesildi: SIA-')).toBeVisible()
    await page.screenshot({ path: join('test-results', 'invoice-return.png') })
    // Açık pencere(ler) kapanana dek Esc (animasyon sırasında ilk tuş kaybolabilir).
    await expect(async () => {
      if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 10_000 })
    // Listede ayrı tür etiketi; 2 x 650 + %20 KDV = 1.560,00 ₺.
    const returnRow = page.getByRole('row', { name: /Satış iadesi/ })
    await expect(returnRow).toContainText('1.560,00 ₺')
    await expect(returnRow).toContainText('SIA-')
  })

  await test.step('fatura dışı gelir/gider: ekleme, iptal ve rapora yansıma (S7-A3.2)', async () => {
    await goTo('Kasa/banka')
    await page.getByRole('tab', { name: 'Gelir/gider' }).click()
    await expect(page.getByText('Bu dönemde gelir veya gider kaydı yok')).toBeVisible()
    // Erişilebilirlik listesindeki gizli kopyayı değil, görünen seçeneği seçer.
    const pick = async (label: string, option: string): Promise<void> => {
      await formItem(label).locator('.ant-select').click()
      await page
        .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
        .filter({ hasText: new RegExp(`^${option}`) })
        .first()
        .click()
    }
    const openForm = async (): Promise<void> => {
      await page.getByRole('button', { name: 'Gelir/gider ekle' }).click()
    }
    await openForm()
    // Kategori seçmeden kaydedilemez.
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Kategori seçin').first()).toBeVisible()
    await pick('Kategori', 'Kira')
    await pick('Kasa/banka hesabı', 'Merkez TL Kasası')
    await fillField('Tutar', '1.500,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Kayıt eklendi')).toBeVisible()
    const rentRow = page.getByRole('row', { name: /Kira/ })
    await expect(rentRow).toContainText('−1.500,00 ₺')
    await expect(rentRow).toContainText('Geçerli')

    // İptal: kayıt silinmez, durum "İptal" olur.
    await rowAction(/Kira/, 'İptal et')
    await page.getByRole('button', { name: 'İptal et', exact: true }).last().click()
    await expect(rentRow).toContainText('İptal')

    // Gelir: faiz geliri 250,00; rapora fatura dışı gelir olarak yansır.
    await openForm()
    await pick('Tür', 'Gelir')
    await pick('Kategori', 'Faiz geliri')
    await pick('Kasa/banka hesabı', 'Merkez TL Kasası')
    await fillField('Tutar', '250,00')
    await page.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByRole('row', { name: /Faiz geliri/ })).toContainText('250,00 ₺')
    await page.screenshot({ path: join('test-results', 'income-expense.png') })

    await goTo('Raporlar')
    await page.getByRole('tab', { name: 'Dönem raporu' }).click()
    await expect(page.getByRole('row', { name: /Gelir \(fatura dışı\)/ })).toContainText('250,00 ₺')
    await expect(page.getByRole('row', { name: /Gider \(fatura dışı\)/ })).toContainText('0,00 ₺')
    await expect(page.getByText('Brüt kâr (satış)')).toBeVisible()
    await page.screenshot({ path: join('test-results', 'gross-profit.png') })
  })

  await test.step('çek/senet: boş durum, kayıt, doğrulama ve süzgeç (S7-A4.2)', async () => {
    await goTo('Çek/senet')
    await expect(page.getByText('Henüz çek veya senet yok')).toBeVisible()
    await page.getByRole('button', { name: 'Çek/senet ekle' }).click()
    const dialog = page.getByRole('dialog', { name: 'Çek/senet ekle' })
    // Boş form kaydedilemez; hatalar alan düzeyinde.
    await dialog.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(dialog).toContainText('Cari seçin')
    await expect(dialog).toContainText('Tutarı girin')
    await expect(dialog).toContainText('Vade tarihini girin')
    await formItem('Cari').locator('.ant-select').click()
    await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .filter({ hasText: 'Ahmet Yılmaz' })
      .first()
      .click()
    await fillField('Numara', 'C-1001')
    await fillField('Banka', 'Ziraat Bankası')
    await fillField('Tutar', '2.500,00')
    await fillField('Vade tarihi', '01.01.2020') // geçmiş vade: "Vadesi geçti"
    await fillField('Düzenleme tarihi', '15.12.2019')
    await dialog.getByRole('button', { name: /^Kaydet/ }).click()
    await expect(page.getByText('Çek/senet kaydedildi')).toBeVisible()
    const row = page.getByRole('row', { name: /C-1001/ })
    await expect(row).toContainText('Alınan çek')
    await expect(row).toContainText('2.500,00 ₺')
    await expect(row).toContainText('Portföyde')
    await expect(row).toContainText('Vadesi geçti')
    await page.screenshot({ path: join('test-results', 'cheques.png') })

    // Aynı numara tekrar girilemez.
    await page.getByRole('button', { name: 'Çek/senet ekle' }).click()
    await formItem('Cari').locator('.ant-select').click()
    await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .filter({ hasText: 'Ahmet Yılmaz' })
      .first()
      .click()
    await fillField('Numara', 'C-1001')
    await fillField('Banka', 'Ziraat Bankası')
    await fillField('Tutar', '100,00')
    await fillField('Vade tarihi', '01.02.2030')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Kaydet/ })
      .click()
    await expect(page.getByRole('dialog')).toContainText('zaten kayıtlı')
    await expect(async () => {
      if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 10_000 })

    // Süzgeç: verilen kayıt yok.
    await page.getByLabel('Yön').click()
    await page.getByTitle('Verilen', { exact: true }).click()
    await expect(page.getByText('Süzgece uyan kayıt yok')).toBeVisible()
  })

  await test.step('çek/senet: tahsil işlemi (S7-A4.3)', async () => {
    await page.getByLabel('Yön').click()
    await page.getByTitle('Alınan ve verilen', { exact: true }).click()
    await rowAction(/C-1001/, 'Tahsil et')
    const dialog = page.getByRole('dialog', { name: /Tahsil et/ })
    await expect(dialog).toContainText('Cari bakiye değişmez')
    // Hesap seçmeden olmaz.
    await dialog.getByRole('button', { name: /^Tahsil et/ }).click()
    await expect(dialog).toContainText('Kasa veya banka hesabı seçin')
    await dialog.locator('.ant-select').click()
    await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .first()
      .click()
    await dialog.getByRole('button', { name: /^Tahsil et/ }).click()
    await expect(page.getByText('Durum güncellendi: Tahsil edildi')).toBeVisible()
    await expect(page.getByRole('row', { name: /C-1001/ })).toContainText('Tahsil edildi')
    await expect(page.getByRole('row', { name: /C-1001/ })).not.toContainText('Vadesi geçti')
  })
  await test.step('fiyat listesi, faturada öneri ve toplu fiyat güncelleme (S7-A5.3)', async () => {
    await goTo('Ürün/stok')
    await page.getByRole('button', { name: 'Fiyat listeleri' }).click()
    const lists = page.getByRole('dialog', { name: 'Fiyat listeleri' })
    await expect(lists).toContainText('Henüz fiyat listesi yok')
    await lists.getByRole('button', { name: 'Yeni liste' }).click()
    await lists.getByRole('button', { name: 'Kaydet' }).click()
    await expect(lists).toContainText('Liste adı en az 2 karakter olmalı')
    await fillField('Liste adı', 'Toptan')
    await selectField('Ürün ekle', 'Kablosuz Fare')
    await lists.getByLabel('Kablosuz Fare liste fiyatı').fill('600,00')
    await formItem('Bu listeyi kullanan cariler').locator('.ant-select').click()
    await chooseOption('Ahmet Yılmaz')
    await page.keyboard.press('Escape') // açık seçenek listesini kapatır
    await lists.getByRole('button', { name: 'Kaydet' }).click()
    await expect(lists.getByRole('row', { name: /Toptan/ })).toContainText('Aktif')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // Faturada: bağlı carinin listesi ve ürünün liste fiyatı önerilir.
    await goTo('Faturalar')
    await page
      .locator('main')
      .getByRole('button', { name: /Yeni fatura/ })
      .click()
    await selectByAria(page.getByLabel('Cari', { exact: true }), 'Ahmet Yılmaz')
    await expect(page.getByText(/Fiyat listesi: Toptan/)).toBeVisible()
    await selectByAria(page.getByLabel('Ürün', { exact: true }).first(), 'Kablosuz Fare')
    await expect(page.getByLabel('Birim fiyat').first()).toHaveValue('600,00')
    await expect(async () => {
      if ((await page.getByRole('dialog').count()) > 0) await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 })
    }).toPass({ timeout: 10_000 })

    // Toplu güncelleme: kart fiyatı %10 artar; önce önizleme.
    await goTo('Ürün/stok')
    await page.getByRole('button', { name: 'Toplu fiyat güncelle' }).click()
    const bulk = page.getByRole('dialog', { name: 'Toplu fiyat güncelle' })
    await bulk.getByRole('button', { name: 'Önizle' }).click()
    await expect(bulk).toContainText('En az bir ürün seçin')
    await bulk.getByRole('button', { name: 'Tüm aktif ürünler' }).click()
    await bulk.getByLabel('Yüzde (eksi indirimdir)').fill('10')
    await bulk.getByRole('button', { name: 'Önizle' }).click()
    const preview = bulk.getByRole('row', { name: /Kablosuz Fare/ })
    await expect(preview).toContainText('650,00 ₺')
    await expect(preview).toContainText('715,00 ₺')
    await page.screenshot({ path: join('test-results', 'bulk-price.png') })
    await bulk.getByRole('button', { name: /ürüne uygula/ }).click()
    await expect(page.getByText(/ürünün kart satış fiyatı güncellendi/)).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('row', { name: /Kablosuz Fare/ })).toContainText('715,00')
  })
  await test.step('hızlı satış: barkod/stok kodu okutma ve sepet (S7-A6.1)', async () => {
    await goTo('Hızlı satış')
    await expect(page.getByText('Sepet boş')).toBeVisible()
    const barcode = page.getByLabel('Barkod', { exact: true })
    await expect(barcode).toBeFocused()
    // USB okuyucu gibi: yaz, Enter.
    await barcode.fill('STK-0001')
    await barcode.press('Enter')
    const row = page.getByRole('row', { name: /Kablosuz Fare/ })
    await expect(row).toContainText('715,00 ₺') // önceki adımda %10 artan kart fiyatı
    await expect(barcode).toBeFocused()
    await expect(barcode).toHaveValue('')
    // Aynı ürün tekrar okutulunca adet artar.
    await barcode.fill('stk-0001')
    await barcode.press('Enter')
    await expect(page.getByLabel('Kablosuz Fare adedi')).toHaveValue('2')
    await expect(page.getByLabel('Genel toplam tutarı')).toHaveText('1.716,00 ₺') // 2 × 715 + %20 KDV
    // Bilinmeyen barkod alan altında hata verir, sepet değişmez.
    await barcode.fill('0000000000000')
    await barcode.press('Enter')
    await expect(page.getByText(/barkodlu veya stok kodlu ürün bulunamadı/)).toBeVisible()
    await expect(page.getByLabel('Kablosuz Fare adedi')).toHaveValue('2')
    // Adet elle değişir; stoktan (17) fazlası uyarı verir.
    await page.getByLabel('Kablosuz Fare adedi').fill('30')
    await expect(page.getByText('Stokta 17 var')).toBeVisible()
    await page.screenshot({ path: join('test-results', 'quick-sale.png') })
    await page.getByRole('button', { name: 'Sepeti temizle' }).click()
    await page.getByRole('button', { name: 'Temizle', exact: true }).click()
    await expect(page.getByText('Sepet boş')).toBeVisible()
  })
  await test.step('hızlı satış: nakit ödeme, para üstü ve fiş (S7-A6.2)', async () => {
    await goTo('Hızlı satış')
    const barcode = page.getByLabel('Barkod', { exact: true })
    await barcode.fill('STK-0001')
    await barcode.press('Enter')
    await page.getByRole('button', { name: 'Ödeme', exact: true }).click()
    const pay = page.getByRole('dialog')
    await expect(pay.getByLabel('Ödenecek tutar')).toHaveText('858,00 ₺') // 715 + %20 KDV
    await pay.getByLabel('Alınan tutar (TL)').fill('1000')
    await expect(pay.getByText(/Para üstü: 142,00/)).toBeVisible()
    await page.screenshot({ path: join('test-results', 'quick-sale-pay.png') })
    await pay.getByRole('button', { name: 'Satışı tamamla' }).click()
    await expect(pay.getByText(/kaydedildi \(Nakit\)/)).toBeVisible()
    await pay.getByRole('button', { name: 'Yeni satış' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('Sepet boş')).toBeVisible()
  })
  await test.step('yatay kaydırma yok: tüm sayfalar 1366 ve 1920 px (S8-A5.1)', async () => {
    const pages = [
      'Özet',
      'Cariler',
      'Faturalar',
      'Hızlı satış',
      'Ürün/stok',
      'Kasa/banka',
      'Çek/senet',
      'Raporlar',
      'Yedekleme',
      'Denetim kaydı',
      'Ayarlar'
    ]
    const overflow: string[] = []
    for (const width of [1366, 1920]) {
      await app.evaluate(({ BrowserWindow }, w) => {
        BrowserWindow.getAllWindows()[0]?.setSize(w, 800)
      }, width)
      await expect
        .poll(() =>
          app.evaluate(
            ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentSize()[0] ?? 0
          )
        )
        .toBeGreaterThanOrEqual(width - 20)
      for (const name of pages) {
        await goTo(name)
        await page.waitForTimeout(500)
        const wide = await page
          .locator('html, .ant-table-content, .ant-table-body, .mht-list, .ant-layout-content')
          .evaluateAll((els: { scrollWidth: number; clientWidth: number }[]) =>
            els.some((el) => el.scrollWidth > el.clientWidth + 1)
          )
        if (wide) overflow.push(`${String(width)} ${name}`)
      }
    }
    expect(overflow).toEqual([])
  })
})
