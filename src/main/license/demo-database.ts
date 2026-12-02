import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { DemoService } from '../services/demo-service'
import { SetupService } from '../services/setup-service'
import { EMPTY_COMPANY_INFO } from '@shared/schemas/company'

export const DEMO_DIR_NAME = 'demo'
export const DEMO_DB_FILE = 'mht_demo.db'
/** Demo kullanıcısının adı; parola rastgele üretilir ve hiçbir yerde gösterilmez/saklanmaz. */
export const DEMO_USERNAME = 'demo'
export const DEMO_COMPANY_TITLE = 'Örnek Ticaret (demo)'

export interface DemoDatabase {
  db: Database.Database
  userId: number
  username: string
}

/**
 * Ayrı örnek veritabanını sıfırdan kurar: eskisi silinir, migration'lar uygulanır, firma ve
 * demo kullanıcısı oluşturulur, örnek veri yüklenir. Gerçek veritabanına hiçbir yerde dokunmaz.
 * Oturum, parolasız ana süreçte kendiliğinden açılır (`registerIpcHandlers` → autoSession).
 */
export async function createDemoDatabase(
  userDataDir: string,
  options: { bcryptCost?: number } = {}
): Promise<DemoDatabase> {
  const dir = join(userDataDir, DEMO_DIR_NAME)
  mkdirSync(dir, { recursive: true })
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    rmSync(join(dir, DEMO_DB_FILE + suffix), { force: true })
  }
  const db = openDatabase(join(dir, DEMO_DB_FILE), loadMigrations())
  try {
    const setup = new SetupService(db, undefined, undefined, { bcryptCost: options.bcryptCost })
    setup.saveCompanyInfo({ ...EMPTY_COMPANY_INFO, title: DEMO_COMPANY_TITLE })
    await setup.createInitialUser({
      username: DEMO_USERNAME,
      // Rastgele ve atılır: demo oturumu parolayla değil ana süreçte açılır.
      password: `Dm1-${randomBytes(18).toString('base64url')}`
    })
    const row = db.prepare('SELECT id FROM User WHERE username = ?').get(DEMO_USERNAME) as
      { id: number } | undefined
    if (!row) throw new Error('Demo kullanıcısı oluşturulamadı')
    const seedSession = new SessionStore()
    seedSession.start(row.id, DEMO_USERNAME)
    new DemoService(db, seedSession, () => true).seedData()
    return { db, userId: row.id, username: DEMO_USERNAME }
  } catch (err) {
    db.close()
    throw err
  }
}
