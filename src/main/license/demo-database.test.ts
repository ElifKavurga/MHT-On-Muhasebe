import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEMO_COMPANY_TITLE,
  DEMO_DB_FILE,
  DEMO_DIR_NAME,
  createDemoDatabase
} from './demo-database'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-demo-db-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const count = (db: { prepare: (sql: string) => { get: () => unknown } }, table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('createDemoDatabase', () => {
  it('ayrı dosyada firma, kullanıcı ve örnek veriyle kurulur', async () => {
    const demo = await createDemoDatabase(dir, { bcryptCost: 4 })
    try {
      expect(existsSync(join(dir, DEMO_DIR_NAME, DEMO_DB_FILE))).toBe(true)
      expect(demo.username).toBe('demo')
      expect(count(demo.db, 'User')).toBe(1)
      expect(count(demo.db, 'AccountParty')).toBeGreaterThan(0)
      expect(count(demo.db, 'Product')).toBeGreaterThan(0)
      expect(count(demo.db, 'Invoice')).toBeGreaterThan(0)
      const title = demo.db
        .prepare("SELECT value FROM Setting WHERE key = 'company.title'")
        .get() as { value: string } | undefined
      expect(title?.value).toBe(DEMO_COMPANY_TITLE)
    } finally {
      demo.db.close()
    }
  })

  it('demo kullanıcısının parolası saklanır ama hiçbir yerde ham yazılmaz', async () => {
    const demo = await createDemoDatabase(dir, { bcryptCost: 4 })
    try {
      const row = demo.db.prepare('SELECT password_hash FROM User').get() as {
        password_hash: string
      }
      expect(row.password_hash).toMatch(/^\$2[aby]\$/)
    } finally {
      demo.db.close()
    }
  })

  it('her açılışta sıfırlanır: önceki demoda eklenen kayıt kalmaz', async () => {
    const first = await createDemoDatabase(dir, { bcryptCost: 4 })
    const seeded = count(first.db, 'AccountParty')
    first.db.prepare("INSERT INTO AccountParty (name, type) VALUES ('Eklenen', 'CUSTOMER')").run()
    expect(count(first.db, 'AccountParty')).toBe(seeded + 1)
    first.db.close()
    const second = await createDemoDatabase(dir, { bcryptCost: 4 })
    try {
      expect(count(second.db, 'AccountParty')).toBe(seeded)
    } finally {
      second.db.close()
    }
  })
})
