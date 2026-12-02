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
 * S8-A2 kabuk: yan menü Ctrl+B ve düğmeyle daralıp açılır, daraltılmışken sayfalara gidilir,
 * tercih uygulama yeniden açılınca hatırlanır.
 */

const USERNAME = 'kabuk'
const PASSWORD = 'Kabuk-Parola-2026'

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

async function launch(): Promise<void> {
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    env: cleanEnv()
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

async function login(): Promise<void> {
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', PASSWORD)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
}

async function sidebarWidth(): Promise<number> {
  const box = await page.locator('.mht-sidebar').boundingBox()
  return Math.round(box?.width ?? 0)
}

test.beforeAll(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-shell-'))
})

test.afterAll(() => {
  rmSync(userDataDir, { recursive: true, force: true })
})

test('yan menü daralır, açılır ve tercih hatırlanır', async () => {
  await launch()

  await test.step('kurulum ve giriş', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Kabuk Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    await expect(page.getByTestId('recovery-code')).toBeVisible()
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    await login()
  })

  await test.step('menü varsayılan olarak açıktır', async () => {
    expect(await sidebarWidth()).toBeGreaterThan(200)
    await expect(page.getByRole('button', { name: 'Menüyü daralt' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  await test.step('Ctrl+B menüyü daraltır; sayfalara yine gidilir', async () => {
    await page.keyboard.press('Control+B')
    await expect(page.getByRole('button', { name: 'Menüyü aç' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    await expect.poll(sidebarWidth).toBeLessThan(100)
    await page.getByRole('menuitem', { name: 'Cariler' }).click()
    await expect(page.getByRole('heading', { name: 'Cariler' })).toBeVisible()
  })

  await test.step('düğme menüyü yeniden açar', async () => {
    await page.getByRole('button', { name: 'Menüyü aç' }).click()
    await expect.poll(sidebarWidth).toBeGreaterThan(200)
    await page.getByRole('button', { name: 'Menüyü daralt' }).click()
    await expect.poll(sidebarWidth).toBeLessThan(100)
  })

  await test.step('uygulama yeniden açılınca menü daraltılmış kalır', async () => {
    await app.close()
    await launch()
    await login()
    await expect(page.getByRole('button', { name: 'Menüyü aç' })).toBeVisible()
    expect(await sidebarWidth()).toBeLessThan(100)
    await page.keyboard.press('Control+B')
    await expect.poll(sidebarWidth).toBeGreaterThan(200)
  })

  await app.close()
})
