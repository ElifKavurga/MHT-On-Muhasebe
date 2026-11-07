import { defineConfig } from '@playwright/test'

/**
 * Electron uçtan uca testleri. Uygulama önce `npm run build` ile derlenir (`out/`); her test
 * geçici bir kullanıcı veri klasörüyle başlar, gerçek veriye dokunmaz.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: 'test-results'
})
