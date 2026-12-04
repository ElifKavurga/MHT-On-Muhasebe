#!/usr/bin/env node
/**
 * Geliştirici betiği (S9-A6.2): uygulamayı derler ve `tests/e2e/demo-paketi.spec.ts` ile
 * `release/demo-paketi/` klasörünü üretir. Kurulum dosyası önceden `npm run dist` ile üretilmiş
 * olmalıdır. Kullanım: npm run demo:paketi
 */
import { execSync } from 'node:child_process'

const env = { ...process.env, MHT_DEMO_PAKETI: '1' }
delete env.ELECTRON_RUN_AS_NODE

try {
  execSync('npx electron-vite build', { stdio: 'inherit', env })
  execSync('npx playwright test demo-paketi', { stdio: 'inherit', env })
} catch {
  process.exit(1)
}
