import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * S9-A1.4 etkinleştirme akışı: deneme bitmiş kurulum kilitli açılır; demo ayrı veritabanıyla
 * oturumsuz açılır; geçersiz lisans nedeniyle reddedilir; geçerli lisans etkinleştirir ve sonraki
 * açılışta kilit yoktur. Lisans denetimi paketsiz sürümde MHT_FORCE_LICENSE=1 ile açılır; test
 * açık anahtarı ve kayıt defterini atlama yalnızca paketsiz sürümde geçerlidir.
 *
 * Not: Playwright altında `app.relaunch` yeni süreç açmaz (uygulama kapanır); test uygulamayı
 * kendisi yeniden açar.
 */

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string
const keys = generateKeyPairSync('ed25519')
const publicKeyPem = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString()
const HOUR = 60 * 60 * 1000

function env(): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') result[key] = value
  }
  return {
    ...result,
    MHT_FORCE_LICENSE: '1',
    MHT_LICENSE_NO_REGISTRY: '1',
    MHT_TEST_LICENSE_PUBLIC_KEY: publicKeyPem
  }
}

async function launch(...extraArgs: string[]): Promise<void> {
  app = await electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`, ...extraArgs],
    env: env()
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
}

async function close(): Promise<void> {
  await app?.close().catch(() => undefined)
  app = null
  killLeftovers()
}

function killLeftovers(): void {
  if (process.platform !== 'win32') return
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${basename(userDataDir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
  ])
}

/** Lisans metni: test özel anahtarıyla imzalı, tek satır. */
function licenseText(machineId: string): string {
  const payload = [
    'MHT-LICENSE\n' + JSON.stringify([1, 'E2E-1', machineId, 'E2E Deneme', 0, '2026-12-02'])
  ]
  const imza = sign(null, Buffer.from(payload[0] as string, 'utf8'), keys.privateKey).toString(
    'base64url'
  )
  const file = {
    v: 1,
    lisansNo: 'E2E-1',
    bilgisayarKimligi: machineId,
    musteri: 'E2E Deneme',
    anaSurum: 0,
    verilis: '2026-12-02',
    imza
  }
  return 'MHT-LIS.' + Buffer.from(JSON.stringify(file), 'utf8').toString('base64url')
}

test.beforeAll(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-lisans-'))
  // Deneme 10 gün önce başlamış: süresi dolmuş.
  const start = Date.now() - 240 * HOUR
  writeFileSync(
    join(userDataDir, 'lisans-durumu.json'),
    JSON.stringify({ start, lastSeen: start + HOUR })
  )
})

test.afterAll(async () => {
  await close()
  rmSync(userDataDir, { recursive: true, force: true })
})

test('deneme bitince kilit, demo, geçersiz ve geçerli lisans', async () => {
  let machineId = ''

  await test.step('kilitli açılır: etkinleştirme ekranı, bilgisayar kimliği görünür', async () => {
    await launch()
    await expect(page.getByRole('heading', { name: 'Lisans etkinleştirme' })).toBeVisible()
    await expect(page.getByText('Deneme süresi bitti')).toBeVisible()
    // Kurulum ve giriş ekranları açılmaz.
    await expect(page.getByRole('button', { name: 'Yeni kurulum' })).toHaveCount(0)
    const idText = (await page.locator('code').first().innerText()).trim()
    expect(idText).toMatch(/^MHT(-[A-Z2-9]{5}){4}$/)
    machineId = idText
  })

  await test.step('lisans iste: sabit alıcılı e-posta taslağı kimlik ve unvanla açılır', async () => {
    if (!app) throw new Error('uygulama açık değil')
    // Sistem e-posta programı açılmasın; main süreçteki çağrı yakalanır.
    await app.evaluate(({ shell }) => {
      const g = globalThis as unknown as { __mails: string[] }
      g.__mails = []
      shell.openExternal = (url: string) => {
        g.__mails.push(url)
        return Promise.resolve()
      }
    })
    await page.getByLabel('Firma unvanı').fill('E2E Ticaret Ltd.')
    await page.getByRole('button', { name: 'Lisans iste' }).click()
    await expect(page.getByText(/E-posta taslağı açıldı/)).toBeVisible()
    const mails = await app.evaluate(() => (globalThis as unknown as { __mails: string[] }).__mails)
    expect(mails).toHaveLength(1)
    const url = decodeURIComponent(mails[0] ?? '')
    expect(url.startsWith('mailto:mht.on.muhasebe@gmail.com?')).toBe(true)
    expect(url).toContain(machineId)
    expect(url).toContain('E2E Ticaret Ltd.')
  })

  await test.step('geçersiz lisans nedeniyle reddedilir ve ekran kilitli kalır', async () => {
    await page.getByLabel('Lisans metni').fill('anlamsız metin')
    await page.getByRole('button', { name: 'Metinden etkinleştir' }).click()
    await expect(page.getByText(/Lisans dosyası okunamadı veya bozuk/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Lisans etkinleştirme' })).toBeVisible()

    const other = licenseText('MHT-AAAAA-BBBBB-CCCCC-DDDDD'.replace(/[BCD]/g, '2'))
    await page.getByLabel('Lisans metni').fill(other)
    await page.getByRole('button', { name: 'Metinden etkinleştir' }).click()
    await expect(page.getByText(/başka bir bilgisayar için verilmiş/)).toBeVisible()
  })

  await test.step('demo ayrı veritabanıyla, giriş istemeden açılır', async () => {
    await page.getByRole('button', { name: 'Demo ile incele' }).click()
    await expect(page.getByText('Demo açılıyor.')).toBeVisible()
    await close()
    await launch('--mht-demo')
    await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Demo: veriler gerçek değil' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Giriş yap' })).toHaveCount(0)
    await close()
  })

  await test.step('geçerli lisans etkinleştirir; sonraki açılışta kilit yoktur', async () => {
    await launch()
    await page.getByLabel('Lisans metni').fill(licenseText(machineId))
    await page.getByRole('button', { name: 'Metinden etkinleştir' }).click()
    await expect(page.getByText('Lisans etkinleştirildi. Uygulama yeniden başlıyor.')).toBeVisible()
    await close()

    await launch()
    await expect(page.getByRole('button', { name: 'Yeni kurulum' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Lisans etkinleştirme' })).toHaveCount(0)
  })
})
