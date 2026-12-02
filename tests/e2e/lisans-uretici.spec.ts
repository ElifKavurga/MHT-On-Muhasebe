import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * S9-A1.6 lisans üretici penceresi (`tools/lisans/pencere-main.mjs`): kimlik + müşteri + parola
 * girilir, lisans üretilir ve kayda yazılır. Gerçek anahtar ve kayıt dosyalarına dokunmaz;
 * geçici anahtar, geçici kayıt ve geçici açık anahtar dosyası kullanılır.
 */

const PASSPHRASE = 'pencere-test-parolasi-1'
const MACHINE = 'MHT-AAAAA-22222-33333-44444'

let app: ElectronApplication | null = null
let dir: string
let env: Record<string, string>

test.beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-uretici-e2e-'))
  const tsFile = join(dir, 'license-public-key.ts')
  copyFileSync('src/main/license/license-public-key.ts', tsFile)
  writeFileSync(tsFile, readFileSync(tsFile, 'utf8').replace(/= .*$/m, '= null'))
  env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value
  }
  Object.assign(env, {
    MHT_LISANS_PAROLA: PASSPHRASE,
    MHT_LISANS_ANAHTAR: join(dir, 'anahtar', 'lisans-gizli.lisans-anahtar'),
    MHT_LISANS_KAYIT: join(dir, 'lisans-kayit.json'),
    MHT_LISANS_CIKTI: join(dir, 'uretilenler'),
    MHT_LISANS_ACIK_TS: tsFile
  })
  execFileSync(
    process.execPath,
    [
      'tools/lisans/anahtar.mjs',
      'uret',
      '--anahtar-klasoru',
      join(dir, 'anahtar'),
      '--acik-anahtar-ts',
      tsFile
    ],
    { env, stdio: 'pipe' }
  )
})

test.afterAll(async () => {
  await app?.close().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

test('pencereden lisans üretilir, yanlış parola reddedilir, kayıt yazılır', async () => {
  app = await electron.launch({ args: ['tools/lisans/pencere-main.mjs'], env })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  await page.getByLabel('Bilgisayar kimliği').fill(MACHINE)
  await page.getByLabel('Müşteri adı').fill('Pencere Ticaret')

  await page.getByLabel('Gizli anahtar parolası').fill('yanlis-parola-123')
  await page.getByRole('button', { name: 'Lisans üret' }).click()
  await expect(page.getByText(/Parola yanlış/)).toBeVisible()
  expect(existsSync(join(dir, 'lisans-kayit.json'))).toBe(false)

  await page.getByLabel('Gizli anahtar parolası').fill(PASSPHRASE)
  await page.getByRole('button', { name: 'Lisans üret' }).click()
  await expect(page.getByText(/Lisans L-0001 üretildi/)).toBeVisible()
  const text = await page.getByLabel('Lisans metni').inputValue()
  expect(text.startsWith('MHT-LIS.')).toBe(true)
  // Parola alanı işlemden sonra temizlenir.
  await expect(page.getByLabel('Gizli anahtar parolası')).toHaveValue('')

  const records = JSON.parse(readFileSync(join(dir, 'lisans-kayit.json'), 'utf8')) as {
    lisansNo: string
    musteri: string
    bilgisayarKimligi: string
  }[]
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({
    lisansNo: 'L-0001',
    musteri: 'Pencere Ticaret',
    bilgisayarKimligi: MACHINE
  })
  expect(existsSync(join(dir, 'uretilenler', 'L-0001.lisans'))).toBe(true)
})
