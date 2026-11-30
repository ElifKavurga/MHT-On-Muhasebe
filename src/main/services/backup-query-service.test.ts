import type Database from 'better-sqlite3'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { backupListRequestSchema } from '@shared/schemas/backup'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createIpcHandler } from '../ipc/handler'
import { BackupQueryService } from './backup-query-service'
import { BackupService } from './backup-service'

let dir: string
let db: Database.Database
let session: SessionStore
let backups: BackupService
let minute = 0

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-backup-query-'))
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  session = new SessionStore()
  backups = new BackupService(db, {
    backupDir: join(dir, 'Yedekler'),
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const req = (input: unknown) => backupListRequestSchema.parse(input)

async function failLocal(): Promise<void> {
  const blocked = join(dir, 'engel')
  writeFileSync(blocked, 'x')
  const failing = new BackupService(db, {
    backupDir: blocked,
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, minute++)
  })
  await failing.createLocalBackup('HOURLY').catch(() => undefined)
}

describe('BackupQueryService', () => {
  it('oturum yoksa liste ve durum reddedilir', () => {
    const q = new BackupQueryService(db, session, true)
    expect(() => q.list(req({}))).toThrow(expect.objectContaining({ code: 'UNAUTHORIZED' }))
    expect(() => q.getStatus()).toThrow(expect.objectContaining({ code: 'UNAUTHORIZED' }))
  })

  it('liste en yeni önce, hedefe göre süzülür ve sayfalanır', async () => {
    session.start(1, 'elif')
    const a = await backups.createLocalBackup('HOURLY')
    const b = await backups.createLocalBackup('MANUAL')
    backups.recordFolderCopy(b, { ok: true, fileName: b.fileName as string, sizeBytes: 1 })
    const q = new BackupQueryService(db, session, true)

    const all = q.list(req({}))
    expect(all.total).toBe(3)
    expect(all.items.map((r) => r.target)).toEqual(['FOLDER', 'LOCAL', 'LOCAL'])

    const local = q.list(req({ target: 'LOCAL', pageSize: 25, page: 2 }))
    expect(local.total).toBe(2)
    expect(local.items).toEqual([])
    expect(q.list(req({ target: 'LOCAL' })).items.map((r) => r.id)).toEqual([b.id, a.id])
    expect(q.list(req({ target: 'FOLDER' })).total).toBe(1)
  })

  it('durum: son başarılı yerel yedek; en son deneme başarısızsa o da döner', async () => {
    session.start(1, 'elif')
    const q = new BackupQueryService(db, session, true)
    expect(q.getStatus()).toEqual({ available: true, lastLocalOk: null, lastLocalFailure: null })

    const ok = await backups.createLocalBackup('HOURLY')
    await failLocal()
    const status = q.getStatus()
    expect(status.lastLocalOk?.id).toBe(ok.id)
    expect(status.lastLocalFailure?.status).toBe('FAILED')

    const okAgain = await backups.createLocalBackup('HOURLY')
    expect(q.getStatus()).toMatchObject({
      lastLocalOk: { id: okAgain.id },
      lastLocalFailure: null
    })
  })

  it('klasöre kopya hatası yerel yedek durumunu bozmaz', async () => {
    session.start(1, 'elif')
    const ok = await backups.createLocalBackup('HOURLY')
    backups.recordFolderCopy(ok, { ok: false, reason: 'TARGET_MISSING' })
    expect(new BackupQueryService(db, session, true).getStatus().lastLocalFailure).toBeNull()
  })

  it('zamanlayıcı yoksa available false', () => {
    session.start(1, 'elif')
    expect(new BackupQueryService(db, session, false).getStatus().available).toBe(false)
  })
})

describe('backup:list IPC şeması', () => {
  it.each([[{ pageSize: 30 }], [{ page: 0 }], [{ target: 'S3' }], [{ search: 'x' }]])(
    'geçersiz istek reddedilir: %j',
    async (payload) => {
      session.start(1, 'elif')
      const q = new BackupQueryService(db, session, true)
      const handler = createIpcHandler('backup:list', (r) => q.list(r))
      expect(await handler(payload)).toMatchObject({
        ok: false,
        code: AppErrorCode.VALIDATION_ERROR
      })
    }
  )

  it('boş istek varsayılanlarla çalışır', async () => {
    session.start(1, 'elif')
    const q = new BackupQueryService(db, session, true)
    const handler = createIpcHandler('backup:list', (r) => q.list(r))
    expect(await handler({})).toEqual({ ok: true, data: { items: [], total: 0 } })
  })
})
