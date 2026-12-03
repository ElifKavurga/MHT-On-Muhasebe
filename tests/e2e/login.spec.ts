import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * S9-A3.2 giriş ve oturum senaryosu: kurulum -> yanlış parola -> giriş -> çıkış -> yeniden açılışta
 * oturum yok -> kurtarma koduyla sıfırlama (kod tek kullanımlık) -> parola değiştirme -> veri
 * klasöründe ham parola ve kurtarma kodu yok.
 */

const USERNAME = 'zeta.kullanici'
const FIRST = 'Ilk-Parola-2026'
const SECOND = 'Ikinci-Parola-2026'
const THIRD = 'Ucuncu-Parola-2026'
const WRONG = 'Kullanıcı adı veya parola hatalı'

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string
let recoveryCode = ''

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

function formItem(label: string): Locator {
  return page.locator('.ant-form-item').filter({ has: page.locator(`label[title="${label}"]`) })
}

async function fillField(label: string, value: string): Promise<void> {
  await formItem(label).locator('input, textarea').first().fill(value)
}

const menu = (): Locator => page.getByRole('menuitem', { name: 'Cariler' })

async function tryLogin(password: string): Promise<void> {
  await fillField('Kullanıcı adı', USERNAME)
  await fillField('Parola', password)
  await page.getByRole('button', { name: 'Giriş yap' }).click()
}

async function expectRejected(password: string): Promise<void> {
  await tryLogin(password)
  await expect(page.getByText(WRONG)).toBeVisible()
  await expect(menu()).toHaveCount(0)
}

async function login(password: string): Promise<void> {
  await tryLogin(password)
  await expect(menu()).toBeVisible()
}

async function logout(): Promise<void> {
  await page.getByRole('button', { name: 'Çıkış yap' }).click()
  await expect(page.getByRole('button', { name: 'Giriş yap' })).toBeVisible()
}

/** Arayüzden bağımsız olarak, ana sürecin korumalı bir kanala verdiği yanıt kodu. */
const protectedCall = (): Promise<unknown> =>
  page.evaluate(`window.api.company.get().then((r) => (r.ok ? 'AÇIK' : r.code))`)

async function resetWithCode(code: string, password: string): Promise<void> {
  await page.getByRole('button', { name: /Parolamı unuttum/ }).click()
  await fillField('Kurtarma kodu', code)
  await fillField('Yeni parola', password)
  await fillField('Yeni parola (tekrar)', password)
  await page.getByRole('button', { name: 'Parolayı sıfırla' }).click()
}

function allFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? allFiles(path) : [path]
  })
}

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-login-'))
  await launch()
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
})

test('giriş, oturum kapatma, kurtarma kodu ve parola değiştirme', async () => {
  await test.step('kurulum; kurtarma kodu bir kez gösterilir', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', 'Giriş Deneme Ltd.')
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', FIRST)
    await fillField('Parola tekrarı', FIRST)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    const code = page.getByText(/^MHT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    recoveryCode = (await code.textContent()) ?? ''
    expect(recoveryCode).toMatch(/^MHT-/)
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
  })

  await test.step('yanlış parola reddedilir, oturum açılmaz', async () => {
    expect(await protectedCall()).toBe('UNAUTHORIZED')
    await expectRejected('yanlis-parola')
    await expect(formItem('Parola').locator('input')).toHaveValue('')
    expect(await protectedCall()).toBe('UNAUTHORIZED')
  })

  await test.step('giriş açar; çıkış ana süreçte de oturumu kapatır', async () => {
    await login(FIRST)
    expect(await protectedCall()).toBe('AÇIK')
    await logout()
    expect(await protectedCall()).toBe('UNAUTHORIZED')
  })

  await test.step('oturum diske yazılmaz: yeniden açılışta giriş istenir', async () => {
    await login(FIRST)
    await app?.close()
    await launch()
    await expect(page.getByRole('button', { name: 'Giriş yap' })).toBeVisible()
    expect(await protectedCall()).toBe('UNAUTHORIZED')
  })

  await test.step('yanlış kurtarma kodu reddedilir', async () => {
    await resetWithCode('MHT-2222-3333-4444', SECOND)
    await expect(page.getByText(/Kurtarma kodu hatalı/).first()).toBeVisible()
    await page.getByRole('button', { name: 'Girişe dön' }).click()
  })

  await test.step('doğru kodla sıfırlama: eski parola geçmez, yenisi geçer', async () => {
    await resetWithCode(recoveryCode.toLowerCase(), SECOND)
    await expect(page.getByText(/Parola sıfırlandı/)).toBeVisible()
    await expectRejected(FIRST)
    await login(SECOND)
    await logout()
  })

  await test.step('kullanılan kurtarma kodu ikinci kez çalışmaz', async () => {
    await resetWithCode(recoveryCode, THIRD)
    await expect(page.getByText(/Kurtarma kodu hatalı/).first()).toBeVisible()
    await page.getByRole('button', { name: 'Girişe dön' }).click()
  })

  await test.step('parola değiştirme ve yeni kurtarma kodu', async () => {
    await login(SECOND)
    await page.getByRole('menuitem', { name: 'Ayarlar' }).click()
    await page.getByRole('tab', { name: 'Güvenlik' }).click()
    await fillField('Mevcut parola', 'yanlis-parola')
    await fillField('Yeni parola', THIRD)
    await fillField('Yeni parola (tekrar)', THIRD)
    await page.getByRole('button', { name: 'Parolayı değiştir' }).click()
    await expect(page.getByText('Mevcut parola hatalı.').first()).toBeVisible()
    await fillField('Mevcut parola', SECOND)
    await fillField('Yeni parola', THIRD)
    await fillField('Yeni parola (tekrar)', THIRD)
    await page.getByRole('button', { name: 'Parolayı değiştir' }).click()
    await expect(page.locator('.ant-message').getByText(/Parola/)).toBeVisible()
    await page.locator('input[autocomplete="current-password"]').last().fill(THIRD)
    await page.getByRole('button', { name: 'Yeni kurtarma kodu üret' }).click()
    const fresh = (await page.getByTestId('new-recovery-code').textContent()) ?? ''
    expect(fresh).toMatch(/^MHT-/)
    expect(fresh).not.toBe(recoveryCode)
    recoveryCode = fresh
    await logout()
    await expectRejected(SECOND)
    await login(THIRD)
  })

  await test.step('veri klasöründe ham parola ve kurtarma kodu yok', async () => {
    await app?.close()
    app = null
    const secrets = [FIRST, SECOND, THIRD, recoveryCode, recoveryCode.slice(4)]
    // Tarayıcı önbelleği klasörleri dışında kalan her dosya: veritabanı, günlükler, yedekler.
    const files = allFiles(userDataDir)
    expect(files.some((f) => f.endsWith('.db'))).toBe(true)
    expect(files.some((f) => f.endsWith('.log'))).toBe(true)
    const leaks = files.filter((file) => {
      const content = readFileSync(file)
      return secrets.some((s) => content.includes(s))
    })
    expect(leaks).toEqual([])
  })
})
