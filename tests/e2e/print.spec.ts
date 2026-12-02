import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * S7-A1.1 yazdırma altyapısı: Ayarlar > Yazdırma'dan deneme sayfası gerçek Electron `printToPDF` ile
 * A4 PDF olarak kaydedilir; önizleme penceresi betiksiz açılır ve menüsünden PDF kaydedilir.
 */

const USERNAME = 'yazdirma'
const PASSWORD = 'Yazdirma-Parola-2026'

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

/** Kayıt penceresini sahteler: seçilen yol `target` olur. */
async function stubSaveDialog(target: string): Promise<void> {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: p })
  }, target)
}

/**
 * Önizleme penceresine gerçek giriş yolundan tuş gönderir (`sendInputEvent`); Playwright'ın CDP tuşları
 * pencerenin `before-input-event` olayına ulaşmaz.
 */
async function pressInPreview(keyCode: string, modifiers: ('control' | 'shift')[]): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, { keyCode, modifiers }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.getTitle().endsWith('önizleme'))
      win?.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
      win?.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    },
    { keyCode, modifiers }
  )
}

/** Kaydedilen PDF: başlık imzası ve A4 sayfa boyutu (595 x 842 pt) denetlenir. */
function expectA4Pdf(path: string): void {
  expect(existsSync(path)).toBe(true)
  const bytes = readFileSync(path)
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect(bytes.length).toBeGreaterThan(1000)
  expect(bytes.toString('latin1')).toMatch(
    /\/MediaBox\s*\[\s*0 0 59[45](\.\d+)? 84[12](\.\d+)?\s*\]/
  )
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-print-'))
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

test('deneme sayfası PDF ve önizleme', async () => {
  await test.step('kurulum ve giriş', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Yazdırma Deneme Ltd.')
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
    await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
  })

  await test.step('yazdırılamaz ekranda Ctrl+P kısa bilgi verir', async () => {
    await page.keyboard.press('Control+P')
    await expect(page.getByText('Bu ekran yazdırılamaz.')).toBeVisible()
  })

  await test.step('Ayarlar > Yazdırma: Yazdır menüsünden PDF olarak kaydet', async () => {
    await page.getByRole('menuitem', { name: 'Ayarlar' }).click()
    await page.getByRole('tab', { name: 'Yazdırma' }).click()
    const target = join(userDataDir, 'deneme-ayarlar.pdf')
    await stubSaveDialog(target)
    await page.getByRole('button', { name: /Yazdır$/ }).click()
    await page.getByRole('menuitem', { name: /^PDF olarak kaydet/ }).click()
    await expect(page.getByText('PDF kaydedildi: deneme-ayarlar.pdf')).toBeVisible()
    expectA4Pdf(target)
  })

  await test.step('Ctrl+Shift+P doğrudan PDF kaydeder', async () => {
    const target = join(userDataDir, 'deneme-kisayol.pdf')
    await stubSaveDialog(target)
    await page.keyboard.press('Control+Shift+P')
    await expect(page.getByText('PDF kaydedildi: deneme-kisayol.pdf')).toBeVisible()
    expectA4Pdf(target)
  })

  await test.step('önizleme penceresi: betiksiz; Ctrl+S ile PDF, Esc ile kapanır', async () => {
    const opened = app.waitForEvent('window')
    await page.keyboard.press('Control+P')
    const preview = await opened
    await preview.waitForLoadState('domcontentloaded')
    await expect(preview.locator('h1')).toHaveText('Yazdırma Deneme Ltd.')
    await expect(preview.getByText('Türkçe karakterler: ç Ç ğ Ğ ı İ ö Ö ş Ş ü Ü')).toBeVisible()

    // Önizlemede betik, preload köprüsü ve uzak içerik yoktur.
    const title = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .map((w) => w.getTitle())
        .find((t) => t.endsWith('önizleme'))
    )
    expect(title).toBe('Deneme sayfası - önizleme')
    await expect(preview.locator('script')).toHaveCount(0)
    await expect(preview.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      /default-src 'none'/
    )
    expect(await preview.evaluate(() => 'api' in globalThis)).toBe(false)

    await preview.screenshot({ path: join('test-results', 'print-preview.png') })

    const target = join(userDataDir, 'deneme-onizleme.pdf')
    await stubSaveDialog(target)
    // Ctrl+S = "PDF olarak kaydet"; sonuç bilgi penceresi sahtelenir.
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false })
    })
    await pressInPreview('S', ['control'])
    await expect.poll(() => existsSync(target)).toBe(true)
    expectA4Pdf(target)

    const closed = preview.waitForEvent('close')
    await pressInPreview('Escape', [])
    await closed
  })

  await test.step('denetim kaydında üç PDF kaydı, dosya yolu yok', async () => {
    await page.getByRole('menuitem', { name: 'Denetim kaydı' }).click()
    await expect(page.getByText('Belge PDF olarak kaydedildi')).toHaveCount(3)
    await expect(page.getByText(userDataDir)).toHaveCount(0)
  })
})
