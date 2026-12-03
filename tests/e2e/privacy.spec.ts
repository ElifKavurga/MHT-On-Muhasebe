import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { gunzipSync } from 'node:zlib'

/**
 * S9-A3.3 kişisel veri taraması: tanınır deneme verisiyle kurulum, cari, PDF, dışa aktarma, yedek ve
 * hata; sonra günlükler, hata raporu, tarayıcı deposu, dosya adları ve yedek içeriği taranır.
 */

const USERNAME = 'zzkullanici.kanarya'
const PASSWORD = 'ZzParola-Kanarya-2026'
const COMPANY = 'Zzfirma Kanarya Ltd'
const PARTY = {
  name: 'Zzmusteri Kanarya',
  taxNumber: '9871234560',
  phone: '0532 987 65 43',
  email: 'zzkanarya@ornek.com',
  address: 'Zzsokak Kanarya Caddesi 7'
}
/** Veritabanı (ve yedeği) dışında hiçbir yerde geçmemesi gerekenler. */
const PERSONAL = [USERNAME, COMPANY, 'Zzmusteri', ...Object.values(PARTY)]

let app: ElectronApplication | null = null
let page: Page
let userDataDir: string
let outputDir: string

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

/** Preload API'si üzerinden çağrı; başarısızsa test düşer. */
async function api(call: string): Promise<unknown> {
  const result = await page.evaluate<{ ok: boolean; data: unknown }>(`window.api.${call}`)
  expect(result, call).toMatchObject({ ok: true })
  return result.data
}

/** Kayıt penceresini verilen yolu seçmiş gibi yapar. */
async function saveTo(path: string): Promise<void> {
  await app?.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: p })
  }, path)
}

function allFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? allFiles(path) : [path]
  })
}

const found = (content: Buffer | string, values: string[]): string[] =>
  values.filter((v) => content.includes(v))

test.beforeAll(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), 'mht-e2e-privacy-'))
  outputDir = mkdtempSync(join(tmpdir(), 'mht-e2e-privacy-cikti-'))
  app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  for (const dir of [userDataDir, outputDir]) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})

test('günlük, hata raporu, depo ve dosya adlarında kişisel veri yok; yedekte sır yok', async () => {
  let recoveryCode = ''
  await test.step('kurulum ve giriş', async () => {
    await page.getByRole('button', { name: 'Yeni kurulum' }).click()
    await fillField('Unvan', COMPANY)
    await page.getByRole('button', { name: 'Kaydet ve devam et' }).click()
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', PASSWORD)
    await fillField('Parola tekrarı', PASSWORD)
    await page.getByRole('button', { name: 'Hesabı oluştur' }).click()
    const code = page.getByText(/^MHT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    recoveryCode = (await code.textContent()) ?? ''
    await page.getByText('Kurtarma kodunu kaydettim').click()
    await page.getByRole('button', { name: 'Giriş ekranına git' }).click()
    // Önce yanlış parola: başarısız giriş de günlüğe düşer.
    await fillField('Kullanıcı adı', USERNAME)
    await fillField('Parola', 'yanlis-parola')
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await expect(page.getByText('Kullanıcı adı veya parola hatalı')).toBeVisible()
    await fillField('Parola', PASSWORD)
    await page.getByRole('button', { name: 'Giriş yap' }).click()
    await expect(page.getByRole('menuitem', { name: 'Cariler' })).toBeVisible()
  })

  await test.step('cari, PDF, dışa aktarma, hata ve yedek', async () => {
    const input = { code: '', type: 'CUSTOMER', taxOffice: '', paymentTermDays: 0, creditLimit: 0 }
    const party = (await api(`accountParty.create(${JSON.stringify({ ...input, ...PARTY })})`)) as {
      id: number
    }
    const pdf = join(outputDir, 'ekstre.pdf')
    await saveTo(pdf)
    expect(
      await api(
        `print.savePdf({ document: 'account-statement', accountPartyId: ${String(party.id)} })`
      )
    ).toMatchObject({ status: 'saved' })
    await saveTo(join(outputDir, 'cariler.csv'))
    expect(
      await api(`export.list({ list: 'account-party', format: 'csv', filters: {} })`)
    ).toMatchObject({ status: 'saved' })
    // Pozitif kontrol: veri gerçekten işlendi.
    expect(readFileSync(join(outputDir, 'cariler.csv'), 'utf8')).toContain(PARTY.name)
    // Yazılamayan hedef: hata yolu da günlüğe düşer.
    await saveTo(join(outputDir, 'yok', PARTY.name, 'ekstre.pdf'))
    await page.evaluate(
      `window.api.print.savePdf({ document: 'account-statement', accountPartyId: ${String(party.id)} })`
    )
    await api('backup.createNow()')
  })

  await test.step('günlük ve hata raporu', async () => {
    const logs = allFiles(join(userDataDir, 'logs'))
    const text = logs.map((f) => readFileSync(f, 'utf8')).join('\n')
    expect(text).toContain('PDF kaydedildi (account-statement)')
    expect(text).toContain('PDF dosyası yazılamadı')
    const secrets = [...PERSONAL, PASSWORD, recoveryCode, userDataDir, outputDir]
    expect(found(text, secrets)).toEqual([])
    const context = await api('errorReport.getContext()')
    expect((context as { logLines: string[] }).logLines.length).toBeGreaterThan(3)
    expect(found(JSON.stringify(context), [...secrets, basename(userDataDir)])).toEqual([])
  })

  await test.step('yedek: veri içindedir, ham parola ve kurtarma kodu değil; adı veri taşımaz', () => {
    const backups = allFiles(join(userDataDir, 'Yedekler'))
    const archive = backups.find((f) => f.endsWith('.db.gz'))
    expect(basename(archive ?? '')).toMatch(/^mht-\d{8}-\d{4}-[0-9A-Za-z.+-]+\.db\.gz$/)
    const content = gunzipSync(readFileSync(archive ?? ''))
    expect(content.includes(PARTY.name)).toBe(true)
    expect(found(content, [PASSWORD, recoveryCode, recoveryCode.slice(4)])).toEqual([])
  })

  await test.step('uygulama kapandıktan sonra veri klasörünün geri kalanı', async () => {
    await app?.close()
    app = null
    const rest = allFiles(userDataDir).filter((f) => !/\.(db|db-wal|db-shm|gz)$/.test(f))
    expect(rest.length).toBeGreaterThan(0)
    const leaks = rest.flatMap((file) =>
      found(readFileSync(file), [...PERSONAL, PASSWORD, recoveryCode]).map(
        (value) => `${relative(userDataDir, file)}: ${value}`
      )
    )
    expect(leaks).toEqual([])
    expect(found(allFiles(userDataDir).join('\n'), PERSONAL)).toEqual([])
  })

  await test.step('açılışta yarım kalan geçici veri dosyaları silinir', async () => {
    const copy = join(userDataDir, '.restore-0123456789ab.db')
    const printDir = mkdtempSync(join(tmpdir(), 'mht-print-'))
    writeFileSync(copy, PARTY.name)
    writeFileSync(join(printDir, 'belge.html'), PARTY.name)
    app = await electron.launch({ args: ['.', `--user-data-dir=${userDataDir}`], env: cleanEnv() })
    await (await app.firstWindow()).waitForLoadState('domcontentloaded')
    expect(allFiles(userDataDir)).not.toContain(copy)
    expect(readdirSync(tmpdir())).not.toContain(basename(printDir))
  })
})
