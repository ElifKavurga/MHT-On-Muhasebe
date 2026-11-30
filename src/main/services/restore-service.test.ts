import type Database from 'better-sqlite3'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppErrorCode } from '@shared/constants/error-codes'
import { SessionStore } from '../auth/session-store'
import { loadMigrations } from '../db/migrations-loader'
import { openDatabase } from '../db/open-database'
import { createIpcHandler } from '../ipc/handler'
import { BackupService } from './backup-service'
import { RESTORE_NOT_READY_MESSAGE, RestoreService } from './restore-service'

let dir: string
let db: Database.Database
let session: SessionStore
let backups: BackupService
let chooseFile: ReturnType<typeof vi.fn<() => Promise<string | null>>>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mht-restore-'))
  db = openDatabase(join(dir, 'mht_local.db'), loadMigrations())
  session = new SessionStore()
  backups = new BackupService(db, {
    backupDir: join(dir, 'Yedekler'),
    appVersion: '0.1.0',
    now: () => new Date(2026, 10, 30, 9, 5)
  })
  chooseFile = vi.fn(() => Promise.resolve<string | null>(null))
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const service = (b: BackupService | null = backups): RestoreService =>
  new RestoreService(db, session, b, chooseFile)

describe('RestoreService.pickFile', () => {
  it('oturum yoksa reddedilir, pencere açılmaz', async () => {
    await expect(service().pickFile()).rejects.toMatchObject({ code: AppErrorCode.UNAUTHORIZED })
    expect(chooseFile).not.toHaveBeenCalled()
  })

  it('vazgeçilirse cancelled döner', async () => {
    session.start(1, 'elif')
    expect(await service().pickFile()).toEqual({ status: 'cancelled' })
  })

  it('kayıtlı yedeğin USB kopyası: sağlama toplamı tanınır, yol arayüze gitmez', async () => {
    session.start(1, 'elif')
    const record = await backups.createLocalBackup('MANUAL')
    const usbCopy = join(dir, 'usb-kopya.db.gz')
    copyFileSync(join(dir, 'Yedekler', record.fileName as string), usbCopy)
    chooseFile.mockResolvedValueOnce(usbCopy)

    const result = await service().pickFile()

    expect(result).toMatchObject({
      status: 'picked',
      fileName: 'usb-kopya.db.gz',
      sizeBytes: record.sizeBytes,
      checksumKnown: true
    })
    if (result.status !== 'picked') throw new Error('seçilmedi')
    expect(result.token).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(result)).not.toContain(dir)
  })

  it('kayıtsız dosya: checksumKnown false', async () => {
    session.start(1, 'elif')
    const foreign = join(dir, 'baska-bilgisayar.db.gz')
    writeFileSync(foreign, 'yabancı yedek')
    chooseFile.mockResolvedValueOnce(foreign)
    expect(await service().pickFile()).toMatchObject({ status: 'picked', checksumKnown: false })
  })

  it('uzantısı .db.gz olmayan dosya reddedilir', async () => {
    session.start(1, 'elif')
    const other = join(dir, 'fatura.pdf')
    writeFileSync(other, 'x')
    chooseFile.mockResolvedValueOnce(other)
    await expect(service().pickFile()).rejects.toMatchObject({
      code: AppErrorCode.VALIDATION_ERROR
    })
  })

  it('okunamayan dosya (USB çıkarıldı) için ne yapılacağı söylenir', async () => {
    session.start(1, 'elif')
    chooseFile.mockResolvedValueOnce(join(dir, 'yok.db.gz'))
    await expect(service().pickFile()).rejects.toMatchObject({
      code: AppErrorCode.NOT_FOUND,
      message: expect.stringMatching(/USB bellek takılı mı/) as unknown
    })
  })
})

describe('RestoreService.resolveSource ve restore', () => {
  it('listedeki yerel yedek çözülür', async () => {
    session.start(1, 'elif')
    const record = await backups.createLocalBackup('HOURLY')
    const source = service().resolveSource({ source: 'backup', backupId: record.id })
    expect(source).toMatchObject({
      fileName: record.fileName,
      sha256: record.sha256,
      record: { id: record.id }
    })
  })

  it('silinmiş veya olmayan yedek reddedilir', () => {
    session.start(1, 'elif')
    expect(() => service().resolveSource({ source: 'backup', backupId: 99 })).toThrow(
      expect.objectContaining({ code: AppErrorCode.NOT_FOUND })
    )
  })

  it('seçilen dosya token ile çözülür; eski veya uydurma token reddedilir', async () => {
    session.start(1, 'elif')
    const s = service()
    const file = join(dir, 'a.db.gz')
    writeFileSync(file, 'x')
    chooseFile.mockResolvedValue(file)
    const first = await s.pickFile()
    const second = await s.pickFile()
    if (first.status !== 'picked' || second.status !== 'picked') throw new Error('seçilmedi')

    expect(s.resolveSource({ source: 'file', token: second.token })).toMatchObject({
      path: file,
      record: null
    })
    expect(() => s.resolveSource({ source: 'file', token: first.token })).toThrow(
      expect.objectContaining({ code: AppErrorCode.NOT_FOUND })
    )
    expect(() => s.resolveSource({ source: 'file', token: 'f'.repeat(32) })).toThrow(
      expect.objectContaining({ code: AppErrorCode.NOT_FOUND })
    )
  })

  it('bu adımda geri yükleme yapılmaz: kaynak doğrulanır, "henüz etkin değil" döner, veri değişmez', async () => {
    session.start(1, 'elif')
    const record = await backups.createLocalBackup('HOURLY')
    const before = db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()
    expect(() => service().restore({ source: 'backup', backupId: record.id })).toThrow(
      expect.objectContaining({
        code: AppErrorCode.BUSINESS_RULE,
        message: RESTORE_NOT_READY_MESSAGE
      })
    )
    expect(db.prepare('SELECT COUNT(*) FROM BackupLog').pluck().get()).toBe(before)
  })

  it('oturum yoksa geri yükleme reddedilir', () => {
    expect(() => service().restore({ source: 'backup', backupId: 1 })).toThrow(
      expect.objectContaining({ code: AppErrorCode.UNAUTHORIZED })
    )
  })

  it('yedekleme kurulamadıysa listeden geri yükleme anlaşılır hata verir', () => {
    session.start(1, 'elif')
    expect(() => service(null).resolveSource({ source: 'backup', backupId: 1 })).toThrow(
      expect.objectContaining({ code: AppErrorCode.BUSINESS_RULE })
    )
  })
})

describe('backup:restore IPC şeması', () => {
  it.each([
    [{}],
    [{ source: 'backup' }],
    [{ source: 'backup', backupId: 0 }],
    [{ source: 'file', token: 'C:\\Yedek\\a.db.gz' }],
    [{ source: 'file', path: 'C:\\Yedek\\a.db.gz' }],
    [{ source: 'backup', backupId: 1, path: 'x' }]
  ])('geçersiz istek reddedilir: %j', async (payload) => {
    session.start(1, 'elif')
    const s = service()
    const handler = createIpcHandler('backup:restore', (r) => s.restore(r))
    expect(await handler(payload)).toMatchObject({
      ok: false,
      code: AppErrorCode.VALIDATION_ERROR
    })
  })
})
